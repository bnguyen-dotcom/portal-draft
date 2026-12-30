"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canSeeSchedules, logAccess, visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { today } from "../../lib/school-calendar";
import { can, getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import type { SaveState } from "../grades/actions";
import { isId } from "../grades/data";
import { enrolledNow, THIS_YEAR } from "./data";

const failed = (message: string): SaveState => ({ message, isError: true });
const saved = (message: string): SaveState => ({ message, isError: false });
const NOT_ALLOWED = "You can't change this school's classes.";
const CHANGED =
  "Someone else changed these students' classes. Reload the page and try again.";
const COULD_NOT_SAVE = "Couldn't save. Please try again.";
const MAX_REASON = 200;

// Actions can be called directly, so each one checks who is calling.
async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

/** Whether this person may change this school's classes. */
async function canAssign(user: User, schoolId: string) {
  if (!can(user, "assign_classes") || !canSeeSchedules(user)) return false;
  const params: unknown[] = [schoolId];
  const { rows } = await query(
    `SELECT 1 FROM public.schools s WHERE s.school_id = $1
       AND ${visibleSchools(user, "s.school_id", params)}`,
    params,
  );
  return rows.length > 0;
}

/** An elementary teacher's classes this year: $1 is the school, $2 them. */
const homeroom = `SELECT c.class_id, c.seat_limit FROM public.classes c
  JOIN public.teachers t USING (teacher_id)
  WHERE c.school_id = $1::text AND c.teacher_id = $2::uuid AND t.is_active
    AND c.school_year = ${THIS_YEAR} AND c.period IS NULL`;

/** `from` is the teacher they had on the page, or "" for nobody. */
export type StudentMove = { student: string; from: string };

const isMoveList = (moves: unknown): moves is StudentMove[] =>
  Array.isArray(moves) &&
  moves.length > 0 &&
  moves.length <= 200 &&
  moves.every(
    (item) =>
      isUuid(String(item?.student)) &&
      (item.from === "" || isUuid(String(item.from))),
  ) &&
  new Set(moves.map((item) => item.student)).size === moves.length;

/**
 * Gives elementary students a teacher for every subject, from today. Classes
 * they were in keep their grades and are marked as left.
 */
export async function assignStudents(
  schoolId: string,
  teacherId: string,
  moves: StudentMove[],
  reason: string,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (
    typeof schoolId !== "string" ||
    typeof reason !== "string" ||
    !isUuid(String(teacherId)) ||
    !isMoveList(moves)
  ) {
    return failed("Choose students and a teacher.");
  }
  const why = reason.replace(/\s+/g, " ").trim();
  if (why.length > MAX_REASON) {
    return failed(`Reasons can be up to ${MAX_REASON} characters.`);
  }
  const count = `${moves.length} ${moves.length === 1 ? "student" : "students"}`;
  try {
    if (!(await canAssign(user, schoolId))) return failed(NOT_ALLOWED);

    // One statement, so it all saves with its history or none of it does.
    const { rows } = await query<{
      has_target: boolean;
      is_fresh: boolean;
      fits: boolean;
    }>(
      `WITH input AS (
         SELECT student, nullif(teacher, '')::uuid AS from_teacher
         FROM jsonb_to_recordset($3::jsonb) AS x(student uuid, teacher text)
       ), target AS MATERIALIZED (${homeroom}
       ), enrolled AS MATERIALIZED (
         SELECT e.student_uuid FROM ${enrolledNow("$1::text", "$7::date")} e
         WHERE e.grade_level !~ '^([6-9]|1[0-2])$'
       ), current AS MATERIALIZED (
         SELECT DISTINCT g.student_uuid, c.teacher_id
         FROM public.student_classes g JOIN public.classes c USING (class_id)
         JOIN enrolled e USING (student_uuid)
         WHERE g.left_on IS NULL AND c.school_id = $1::text
           AND c.school_year = ${THIS_YEAR} AND c.period IS NULL
       ), checked AS MATERIALIZED (
         SELECT *, has_target AND is_fresh AND fits AS ok FROM (SELECT
           EXISTS (SELECT 1 FROM target) AS has_target,
           NOT EXISTS (
             SELECT 1 FROM input i
             LEFT JOIN current n ON n.student_uuid = i.student
             WHERE n.teacher_id IS DISTINCT FROM i.from_teacher
               OR n.teacher_id = $2::uuid
               OR i.student NOT IN (SELECT student_uuid FROM enrolled)
           ) AS is_fresh,
           -- Going over the limit needs a reason.
           $4::text IS NOT NULL OR coalesce(
             (SELECT count(*) FROM current WHERE teacher_id = $2::uuid)
               + (SELECT count(*) FROM input)
               <= (SELECT min(seat_limit) FROM target), true) AS fits) c
       ), logged AS (
         INSERT INTO public.class_moves (student_uuid, move_number, school_id,
           school_year, from_teacher_id, to_teacher_id, moved_on, reason,
           user_id, moved_by)
         SELECT i.student, 1 + (SELECT coalesce(max(m.move_number), 0)
             FROM public.class_moves m WHERE m.student_uuid = i.student),
           $1::text, ${THIS_YEAR}, i.from_teacher, $2::uuid, $7::date, $4::text,
           $5::text, $6::text
         FROM input i, checked WHERE ok
       ), closed AS (
         -- This includes classes at a school they've left.
         UPDATE public.student_classes g SET left_on = $7::date
         FROM input i, checked, public.classes c
         WHERE ok AND g.student_uuid = i.student AND g.left_on IS NULL
           AND c.class_id = g.class_id AND c.school_year = ${THIS_YEAR}
           AND c.class_id NOT IN (SELECT class_id FROM target)
       ), opened AS (
         -- Someone who comes back gets their earlier grades there back too.
         INSERT INTO public.student_classes (student_uuid, class_id)
         SELECT i.student, t.class_id FROM input i, target t, checked WHERE ok
         ON CONFLICT (student_uuid, class_id) DO UPDATE SET left_on = NULL
       )
       SELECT has_target, is_fresh, fits FROM checked`,
      [
        schoolId,
        teacherId,
        JSON.stringify(
          moves.map(({ student, from }) => ({ student, teacher: from })),
        ),
        why || null,
        user.id,
        user.username,
        today(),
      ],
    );
    const [{ has_target, is_fresh, fits }] = rows;
    if (!has_target) return failed("That teacher has no classes this year.");
    if (!is_fresh) return failed(CHANGED);
    if (!fits) {
      return failed(
        "That's more students than the class has seats for. To go over, give a reason.",
      );
    }
    await logAccess(user, "Assigned classes", {
      detail: `${count} to teacher ${teacherId} at school ${schoolId}`,
    });
  } catch (error) {
    const { code } = error as { code?: string };
    // Two people moved the same student at the same moment.
    if (code === "23505") return failed(CHANGED);
    console.error("Assigning classes failed:", code ?? "no error code");
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved(`Moved ${count}.`);
}

/** Class ids are "" for no class: `from` is the one on the page. */
export type ClassChange = {
  studentId: string;
  schoolId: string;
  period: number;
  from: string;
  to: string;
  reason: string;
};

/**
 * Changes, adds or drops a middle or high school student's class in one
 * period, from today. The class they leave keeps their grades.
 */
export async function changeClass(change: ClassChange): Promise<SaveState> {
  const user = await requireSignedIn();
  const { studentId, schoolId, period, from, to, reason } = change ?? {};
  if (
    !isUuid(String(studentId)) ||
    typeof schoolId !== "string" ||
    !Number.isInteger(period) ||
    period < 1 ||
    period > 12 ||
    ![from, to].every((id) => id === "" || isId(String(id))) ||
    from === to ||
    typeof reason !== "string"
  ) {
    return failed("Choose a class.");
  }
  const why = reason.replace(/\s+/g, " ").trim();
  if (why.length > MAX_REASON) {
    return failed(`Reasons can be up to ${MAX_REASON} characters.`);
  }
  try {
    if (!(await canAssign(user, schoolId))) return failed(NOT_ALLOWED);

    // One statement, so it all saves with its history or none of it does.
    const { rows } = await query<{
      has_target: boolean;
      is_fresh: boolean;
      fits: boolean;
    }>(
      `WITH enrolled AS MATERIALIZED (
         SELECT e.student_uuid, e.grade_level
         FROM ${enrolledNow("$2::text", "$9::date")} e
       ), target AS MATERIALIZED (
         SELECT c.class_id, c.teacher_id, c.seat_limit
         FROM public.classes c JOIN public.teachers t USING (teacher_id)
         WHERE c.class_id = $5::bigint AND c.school_id = $2::text
           AND c.school_year = ${THIS_YEAR} AND c.period = $3::smallint
           AND t.is_active
       ), current AS MATERIALIZED (
         SELECT c.class_id, c.teacher_id
         FROM public.student_classes g JOIN public.classes c USING (class_id)
         WHERE g.student_uuid = $1::uuid AND g.left_on IS NULL
           AND c.school_id = $2::text AND c.school_year = ${THIS_YEAR}
           AND c.period = $3::smallint
       ), checked AS MATERIALIZED (
         SELECT *, has_target AND is_fresh AND fits AS ok FROM (SELECT
           $5::bigint IS NULL OR EXISTS (SELECT 1 FROM target) AS has_target,
           EXISTS (
             SELECT 1 FROM enrolled WHERE student_uuid = $1::uuid
               AND grade_level ~ '^([6-9]|1[0-2])$'
           ) AND CASE WHEN $4::bigint IS NULL
             THEN NOT EXISTS (SELECT 1 FROM current)
             ELSE EXISTS (SELECT 1 FROM current WHERE class_id = $4::bigint)
           END AS is_fresh,
           -- Going over the limit needs a reason.
           $6::text IS NOT NULL OR coalesce((
             SELECT count(*) FROM public.student_classes g
             JOIN enrolled e USING (student_uuid)
             WHERE g.class_id = $5::bigint AND g.left_on IS NULL
           ) < (SELECT seat_limit FROM target), true) AS fits) c
       ), logged AS (
         INSERT INTO public.class_moves (student_uuid, move_number, school_id,
           school_year, from_teacher_id, to_teacher_id, from_class_id,
           to_class_id, moved_on, reason, user_id, moved_by)
         SELECT $1::uuid, 1 + (SELECT coalesce(max(m.move_number), 0)
             FROM public.class_moves m WHERE m.student_uuid = $1::uuid),
           $2::text, ${THIS_YEAR},
           (SELECT teacher_id FROM current WHERE class_id = $4::bigint),
           (SELECT teacher_id FROM target), $4::bigint, $5::bigint, $9::date,
           $6::text, $7::text, $8::text
         FROM checked WHERE ok
       ), closed AS (
         -- This includes classes at a school they've left.
         UPDATE public.student_classes g SET left_on = $9::date
         FROM checked, public.classes c
         WHERE ok AND g.student_uuid = $1::uuid AND g.left_on IS NULL
           AND c.class_id = g.class_id AND c.school_year = ${THIS_YEAR}
           AND (c.class_id = $4::bigint OR c.school_id <> $2::text)
       ), opened AS (
         INSERT INTO public.student_classes (student_uuid, class_id)
         SELECT $1::uuid, t.class_id FROM target t, checked WHERE ok
         ON CONFLICT (student_uuid, class_id) DO UPDATE SET left_on = NULL
       )
       SELECT has_target, is_fresh, fits FROM checked`,
      [
        studentId,
        schoolId,
        period,
        from || null,
        to || null,
        why || null,
        user.id,
        user.username,
        today(),
      ],
    );
    const [{ has_target, is_fresh, fits }] = rows;
    if (!has_target) return failed("That class isn't in this period.");
    if (!is_fresh) return failed(CHANGED);
    if (!fits) return failed("That class is full. To go over, give a reason.");
    await logAccess(user, "Changed schedule", {
      studentId,
      detail: `Period ${period}: class ${from || "none"} to ${to || "none"}`,
    });
  } catch (error) {
    const { code } = error as { code?: string };
    // Two people changed the same student at the same moment.
    if (code === "23505") return failed(CHANGED);
    console.error("Changing a class failed:", code ?? "no error code");
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved("Saved.");
}

/** Reads a seat limit: null for none, or undefined if it isn't valid. */
function readSeats(formData: FormData) {
  const text = String(formData.get("seats") ?? "").trim();
  if (text === "") return null;
  const seats = /^\d{1,3}$/.test(text) ? Number(text) : 0;
  return seats >= 1 && seats <= 100 ? seats : undefined;
}
const BAD_SEATS = "Enter 1 to 100, or leave it empty.";

/** Sets the most students a class with a period should have, or no limit. */
export async function saveClassSeats(
  schoolId: string,
  classId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (typeof schoolId !== "string" || !isId(String(classId))) {
    return failed("That request isn't valid.");
  }
  const seats = readSeats(formData);
  if (seats === undefined) return failed(BAD_SEATS);
  try {
    if (!(await canAssign(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query(
      `UPDATE public.classes SET seat_limit = $3::smallint
       WHERE class_id = $2::bigint AND school_id = $1::text
         AND school_year = ${THIS_YEAR} AND period IS NOT NULL
       RETURNING class_id`,
      [schoolId, classId, seats],
    );
    if (rows.length === 0) return failed("That class isn't at this school.");
    await logAccess(user, "Changed seats", {
      detail: `${seats ?? "No limit"}, class ${classId}`,
    });
  } catch (error) {
    console.error(
      "Saving seats failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved("Saved.");
}

/** Sets the most students an elementary teacher should have, or no limit. */
export async function saveSeats(
  schoolId: string,
  teacherId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (typeof schoolId !== "string" || !isUuid(String(teacherId))) {
    return failed("That request isn't valid.");
  }
  const seats = readSeats(formData);
  if (seats === undefined) return failed(BAD_SEATS);
  try {
    if (!(await canAssign(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query(
      `UPDATE public.classes SET seat_limit = $3::smallint
       WHERE class_id IN (SELECT class_id FROM (${homeroom}) h)
       RETURNING class_id`,
      [schoolId, teacherId, seats],
    );
    if (rows.length === 0) {
      return failed("That teacher has no classes this year.");
    }
    await logAccess(user, "Changed seats", {
      detail: `${seats ?? "No limit"}, teacher ${teacherId} at school ${schoolId}`,
    });
  } catch (error) {
    console.error(
      "Saving seats failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved("Saved.");
}
