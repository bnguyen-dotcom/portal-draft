"use server";

import { logAccess } from "../../../lib/access";
import { hasPeriods } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { isUuid } from "../../../lib/uuid";
import type { User } from "../../../lib/session";
import type { SaveState } from "../../grades/actions";
import { isId } from "../../grades/data";
import { canManageSchedule } from "../access";
import { THIS_YEAR } from "../data";
import {
  canManage,
  type Checks,
  done,
  failed,
  findProblem,
  NOT_ALLOWED,
  read,
  readPeriod,
  requireSignedIn,
  save,
} from "../save-tools";
import { type Choice, planStep, steps } from "./move-up";
import {
  gradesBySchool,
  loadDistrictSchools,
  loadNextStudents,
  loadSchoolGrades,
  NEXT_YEAR,
} from "./plan";

/** A draft covers a whole district, so only people who see all of it. */
const canStart = (user: User) =>
  canManageSchedule(user) && user.scope.type === "all";
const NOT_STARTED = "Next year's draft isn't here. Reload the page.";

/** Copies this year's classes into a draft of next year. */
export async function startPlan(districtId: string): Promise<SaveState> {
  const user = await requireSignedIn();
  if (typeof districtId !== "string" || !canStart(user)) {
    return failed("Only district staff can start next year.");
  }
  return save("Starting next year", async () => {
    // One statement, so a draft always has all of its classes.
    const { rows } = await query<{ school_year: string; classes: number }>(
      `WITH plan AS (
         INSERT INTO public.year_plans (district_id, school_year, started_by)
         SELECT district_id, ${NEXT_YEAR}, $2::text FROM public.districts
         WHERE district_id = $1::text AND ${NEXT_YEAR} IS NOT NULL
         ON CONFLICT DO NOTHING
         RETURNING district_id, school_year
       ), current AS (
         SELECT c.* FROM public.classes c JOIN public.schools s USING (school_id)
         WHERE s.district_id = $1::text AND c.school_year = ${THIS_YEAR}
       ), copied AS (
         INSERT INTO public.planned_classes (district_id, school_year,
           school_id, teacher_id, course_name, period, grades, room,
           seat_limit, credits)
         SELECT p.district_id, p.school_year, c.* FROM plan p, (
           SELECT school_id, teacher_id, course_name, period, '{}'::text[],
             room, seat_limit, credits
           FROM current WHERE period IS NOT NULL
           UNION ALL
           -- Elementary teachers have a class for each subject, all with the
           -- same students, so they become one classroom.
           SELECT h.school_id, h.teacher_id, NULL, NULL, ARRAY(
               SELECT DISTINCT e.grade_level FROM public.student_classes g
               JOIN current x USING (class_id)
               JOIN public.enrollments e ON e.student_uuid = g.student_uuid
                 AND e.school_id = x.school_id AND e.school_year = x.school_year
               WHERE x.teacher_id = h.teacher_id AND x.period IS NULL
                 AND g.left_on IS NULL
             ), min(h.room), min(h.seat_limit), NULL
           FROM current h WHERE h.period IS NULL
           GROUP BY h.school_id, h.teacher_id
         ) c
         RETURNING 1
       )
       SELECT school_year, (SELECT count(*)::int FROM copied) AS classes
       FROM plan`,
      [districtId, user.username],
    );
    if (rows.length === 0) return failed("Next year is already started.");
    const [{ school_year, classes }] = rows;
    await logAccess(user, "Started next year", {
      detail: `${school_year}: ${classes} classes copied`,
    });
    return done(`Started ${school_year} with ${classes} classes.`);
  });
}

/** Deletes a whole draft, with every school's changes. */
export async function removePlan(districtId: string): Promise<SaveState> {
  const user = await requireSignedIn();
  if (typeof districtId !== "string" || !canStart(user)) {
    return failed("Only district staff can delete the draft.");
  }
  return save("Deleting next year's draft", async () => {
    const { rows } = await query<{ school_year: string }>(
      `DELETE FROM public.year_plans
       WHERE district_id = $1 AND school_year = ${NEXT_YEAR}
       RETURNING school_year`,
      [districtId],
    );
    if (rows.length === 0) return failed(NOT_STARTED);
    await logAccess(user, "Deleted next year's draft", {
      detail: rows[0].school_year,
    });
    return done("Deleted.");
  });
}

/** The class being changed, as the page showed it. */
export type PlannedVersion = { id: string; version: number };

/** Adds or changes one of next year's classes, or elementary classrooms. */
export async function savePlannedClass(
  schoolId: string,
  kind: "class" | "homeroom",
  from: PlannedVersion | null,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const isHomeroom = kind === "homeroom";
  const teacher = read(formData, "teacher");
  const room = read(formData, "room");
  const seats = read(formData, "seats");
  const course = read(formData, "course");
  const period = readPeriod(formData);
  const grades = isHomeroom
    ? [...new Set(formData.getAll("grades").map(String))]
    : [];
  if (from && (!isId(String(from.id)) || !Number.isInteger(from.version))) {
    return failed("That request isn't valid.");
  }
  if (teacher && !isUuid(teacher)) return failed("Choose a teacher.");
  if (room.length > 20) return failed("Rooms can be up to 20 characters.");
  if (seats && !(/^\d{1,3}$/.test(seats) && +seats >= 1 && +seats <= 100)) {
    return failed("Seats can be 1 to 100, or empty.");
  }
  if (isHomeroom && grades.length === 0) return failed("Choose a grade.");
  if (!isHomeroom && (!course || course.length > 60)) {
    return failed("Enter a class name, up to 60 characters.");
  }
  if (!isHomeroom && !period) return failed("Choose a period.");

  return save("Changing next year's class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const own = (await loadSchoolGrades(schoolId)).filter(
      (grade) => hasPeriods(grade) !== isHomeroom,
    );
    if (own.length === 0 || !grades.every((grade) => own.includes(grade))) {
      return failed("This school doesn't have those grades.");
    }
    const { rows } = await query<Partial<Checks>>(
      `WITH school AS MATERIALIZED (
         SELECT s.*, p.school_year FROM public.schools s
         JOIN public.year_plans p USING (district_id)
         WHERE s.school_id = $1::text AND p.school_year = ${NEXT_YEAR}
       ), planned AS MATERIALIZED (
         SELECT c.* FROM public.planned_classes c
         JOIN school USING (school_id, school_year)
       ), current AS MATERIALIZED (
         SELECT * FROM planned WHERE planned_id = $2::bigint
           AND (period IS NULL) = ($6::smallint IS NULL)
       ), others AS MATERIALIZED (
         -- Classrooms without a period last all day.
         SELECT * FROM planned WHERE planned_id IS DISTINCT FROM $2::bigint
           AND (period = $6::smallint OR period IS NULL
             OR $6::smallint IS NULL)
       ), checked AS MATERIALIZED (
         SELECT EXISTS (SELECT 1 FROM school)
             AND ($2::bigint IS NULL OR EXISTS (SELECT 1 FROM current))
             AS exists,
           $2::bigint IS NULL OR EXISTS (
             SELECT 1 FROM current WHERE version = $3::int) AS is_fresh,
           $4::uuid IS NULL OR EXISTS (
             SELECT 1 FROM current WHERE teacher_id = $4::uuid
           ) OR EXISTS (
             SELECT 1 FROM public.teachers WHERE teacher_id = $4::uuid
               AND school_id = $1::text AND is_active
           ) AS teacher_ok,
           NOT EXISTS (SELECT 1 FROM others WHERE teacher_id = $4::uuid)
             AS teacher_free,
           NOT EXISTS (SELECT 1 FROM others WHERE lower(room) = lower($7::text))
             AS room_free,
           (SELECT count(*)::int FROM public.planned_places p
             JOIN public.planned_places o USING (student_uuid, school_year)
             WHERE p.planned_id = $2::bigint AND o.planned_id <> p.planned_id
               AND o.slot = $6::smallint) AS clashes
       ), course AS (
         -- Transcripts match classes by name, so keep the usual spelling.
         SELECT coalesce((SELECT k.course_name FROM public.courses k
           WHERE k.district_id = s.district_id
             AND lower(k.course_name) = lower($5::text) LIMIT 1), $5::text)
           AS name FROM school s
       ), ok AS (
         SELECT 1 FROM checked WHERE exists AND is_fresh AND teacher_ok
           AND teacher_free AND room_free AND clashes = 0
       ), added AS (
         INSERT INTO public.planned_classes (district_id, school_year,
           school_id, teacher_id, course_name, period, grades, room,
           seat_limit, credits)
         SELECT s.district_id, s.school_year, s.school_id, $4::uuid,
           course.name, $6::smallint, $9::text[], $7::text, $8::smallint,
           CASE WHEN s.lowest_grade ~ '^(9|1[0-2])$' THEN 1.0 END
         FROM school s, course, ok WHERE $2::bigint IS NULL
       ), changed AS (
         UPDATE public.planned_classes c SET teacher_id = $4::uuid,
           course_name = course.name, period = $6::smallint,
           grades = $9::text[], room = $7::text, seat_limit = $8::smallint,
           version = c.version + 1
         FROM course, ok
         WHERE c.planned_id = $2::bigint AND c.version = $3::int
       )
       SELECT * FROM checked`,
      [
        schoolId,
        from?.id ?? null,
        from?.version ?? null,
        teacher || null,
        isHomeroom ? null : course,
        isHomeroom ? null : period,
        room || null,
        seats || null,
        grades,
      ],
    );
    const problem = findProblem(rows[0]);
    if (problem) return failed(problem);
    const name = isHomeroom
      ? `the grade ${grades.join(", ")} class`
      : `${course}, period ${period}`;
    await logAccess(user, "Planned class", {
      detail: `${from ? `Changed ${from.id}` : "Added"}: ${name}, teacher ${teacher || "none"}, room ${room || "none"}, seats ${seats || "any"} at school ${schoolId}`,
    });
    return done(from ? "Saved." : `Added ${name}.`);
  });
}

export async function removePlannedClass(
  schoolId: string,
  id: string,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isId(String(id))) return failed("That request isn't valid.");
  return save("Removing next year's class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query<{
      course_name: string | null;
      period: number | null;
      grades: string[];
    }>(
      `DELETE FROM public.planned_classes
       WHERE planned_id = $2::bigint AND school_id = $1
         AND school_year = ${NEXT_YEAR}
       RETURNING course_name, period, grades`,
      [schoolId, id],
    );
    if (rows.length === 0) return failed("That class isn't here.");
    const [{ course_name, period, grades }] = rows;
    await logAccess(user, "Planned class", {
      detail: `Removed ${id}: ${course_name ? `${course_name}, period ${period}` : `grade ${grades.join(", ")}`} at school ${schoolId}`,
    });
    return done("Removed.");
  });
}

const isChoice = (value: unknown): value is Choice =>
  typeof value === "string" &&
  ["usual", "school", "repeat", "leaving"].includes(value);

/** Chooses where some of a school's students are next year. */
export async function planStudents(
  schoolId: string,
  students: string[],
  choice: Choice,
  toSchool: string | null,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (
    !Array.isArray(students) ||
    students.length === 0 ||
    students.length > 1000 ||
    !students.every((id) => isUuid(String(id))) ||
    !isChoice(choice) ||
    (choice === "school") !== (typeof toSchool === "string")
  ) {
    return failed("Choose students and what happens next year.");
  }
  return save("Planning students", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows: districts } = await query<{ district_id: string }>(
      `SELECT p.district_id FROM public.year_plans p
       JOIN public.schools s USING (district_id)
       WHERE s.school_id = $1 AND p.school_year = ${NEXT_YEAR}`,
      [schoolId],
    );
    if (districts.length === 0) return failed(NOT_STARTED);
    const [{ district_id }] = districts;
    const [schools, enrolled] = await Promise.all([
      loadDistrictSchools(district_id),
      loadNextStudents(schoolId),
    ]);
    const gradesOf = gradesBySchool(schools);
    const wanted = new Set(students);
    const chosen = enrolled.filter(({ id }) => wanted.has(id));
    if (chosen.length !== wanted.size) {
      return failed(
        "Some of those students aren't at this school now. Reload the page.",
      );
    }
    if (choice === "school") {
      const target = schools.find(({ school_id }) => school_id === toSchool);
      if (!target || toSchool === schoolId) return failed("Choose a school.");
      const wrong = chosen.find(
        ({ grade }) =>
          planStep(
            { school_id: schoolId, grade, choice, to_school: toSchool },
            gradesOf,
          ).step !== "school",
      );
      if (wrong) {
        return failed(
          `${target.school_name} doesn't have the next grade for ${wrong.name}, who is in grade ${wrong.grade} now.`,
        );
      }
    }
    if (choice === "usual") {
      await query(
        `DELETE FROM public.planned_students
         WHERE student_uuid = ANY ($1::uuid[]) AND school_year = ${NEXT_YEAR}`,
        [students],
      );
    } else {
      await query(
        `INSERT INTO public.planned_students (district_id, school_year,
           student_uuid, choice, school_id, planned_by)
         SELECT $1::text, ${NEXT_YEAR}, id, $3::text, $4::text, $5::text
         FROM unnest($2::uuid[]) AS id
         ON CONFLICT (student_uuid, school_year) DO UPDATE SET
           choice = excluded.choice, school_id = excluded.school_id,
           planned_by = excluded.planned_by, planned_at = now()`,
        [district_id, [...wanted], choice, toSchool, user.username],
      );
    }
    // Classes they already had don't fit another grade or school.
    const moved = chosen.filter((student) => {
      const before = planStep(student, gradesOf);
      const after = planStep(
        {
          ...student,
          choice: choice === "usual" ? null : choice,
          to_school: toSchool,
        },
        gradesOf,
      );
      return (
        before.school_id !== after.school_id || before.grade !== after.grade
      );
    });
    if (moved.length > 0) {
      await query(
        `DELETE FROM public.planned_places
         WHERE student_uuid = ANY ($1::uuid[]) AND school_year = ${NEXT_YEAR}`,
        [moved.map(({ id }) => id)],
      );
    }
    const count = `${chosen.length} ${chosen.length === 1 ? "student" : "students"}`;
    await logAccess(user, "Planned students", {
      detail: `${count} at school ${schoolId}: ${choice === "usual" ? steps.up : steps[choice]}${toSchool ? ` to ${toSchool}` : ""}`,
      ...(chosen.length === 1 && { studentId: chosen[0].id }),
    });
    return done(`Saved for ${count}.`);
  });
}
