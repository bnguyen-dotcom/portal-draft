"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  excuses,
  hasPeriods,
  isExcused,
  isKind,
  isPartDay,
  PERIODS,
} from "../../lib/attendance-kinds";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { today } from "../../lib/school-calendar";
import { can, getUser } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import { logAccess } from "../../lib/access";
import { loadChartData } from "./chart-data";
import type { ChartQuery, ChartResult } from "./chart-options";
import { loadAllowedSchools, restrictChart } from "./scope";

export type RollEntry = {
  student_uuid: string;
  kind: string;
  reason: string;
  periods: number[];
};

type Roll = {
  schoolId: string;
  grade: string;
  day: string;
  changes: (RollEntry & { old_kind: string })[];
};

/** Returns a message if anything in the request isn't allowed. */
function findProblem({ schoolId, grade, day, changes }: Roll) {
  if (
    typeof schoolId !== "string" ||
    typeof grade !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(String(day)) ||
    !Array.isArray(changes) ||
    changes.length > 2000
  ) {
    return "That request isn't valid.";
  }
  if (day > today()) return "That day hasn't happened yet.";
  for (const { student_uuid, kind, reason, periods, old_kind } of changes) {
    const isKnown = (value: unknown) => value === "present" || isKind(value);
    if (
      !isUuid(student_uuid) ||
      !isKnown(kind) ||
      !isKnown(old_kind) ||
      !Array.isArray(periods) ||
      periods.some((period) => !PERIODS.includes(period))
    ) {
      return "That request isn't valid.";
    }
    if (isExcused(kind) && !excuses.includes(reason)) {
      return "Choose a reason for each excused absence.";
    }
    if (isPartDay(kind) && hasPeriods(grade) && periods.length === 0) {
      return "Choose the periods missed for each partial day.";
    }
  }
  return null;
}

/** Saves one grade's attendance for a day and logs what was changed. */
export async function saveRoll(roll: Roll): Promise<{ error: string } | null> {
  const user = await getUser();
  if (!user) redirect("/");

  const notAllowed = { error: "You can't take attendance for these students." };
  if (!can(user, "take_attendance")) return notAllowed;
  const problem = findProblem(roll);
  if (problem) return { error: problem };

  const { schoolId, grade, day, changes } = roll;
  try {
    const allowed = await loadAllowedSchools(user);
    if (allowed && !allowed.has(schoolId)) return notAllowed;
    const teacherId = allowed?.get(schoolId) || null;

    // One statement, so it all saves or none of it does. Nothing saves unless
    // it's a school day, every student was enrolled in this school and grade
    // that day, and nobody else has changed the same students meanwhile.
    const { rows } = await query<{ ok: boolean }>(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($4::jsonb) AS x(
           student_uuid uuid, kind text, reason text, periods smallint[],
           old_kind text)
       ), checked AS (
         SELECT EXISTS (
           SELECT 1 FROM public.schools sc
           JOIN public.school_days d USING (district_id)
           WHERE sc.school_id = $1 AND d.day = $3::date
         ) AND NOT EXISTS (
           SELECT 1 FROM input i
           LEFT JOIN public.absences a
             ON a.student_uuid = i.student_uuid AND a.day = $3::date
           WHERE coalesce(a.kind, 'present') <> i.old_kind OR NOT EXISTS (
             SELECT 1 FROM public.enrollments e
             WHERE e.student_uuid = i.student_uuid AND e.school_id = $1
               AND e.grade_level = $2 AND e.entry_date <= $3::date
               AND coalesce(e.exit_date, 'infinity') >= $3::date
           ) OR ($6::uuid IS NOT NULL AND NOT EXISTS (
             -- Teachers can only change their current students, this year.
             SELECT 1 FROM public.student_classes g
             JOIN public.classes c USING (class_id)
             JOIN public.school_days d ON d.school_year = c.school_year
             WHERE g.student_uuid = i.student_uuid AND g.left_on IS NULL
               AND c.teacher_id = $6
               AND c.school_id = $1 AND d.day = $3::date
               AND c.school_year = (SELECT max(school_year) FROM public.classes)
           ))
         ) AS ok
       ), logged AS (
         INSERT INTO public.attendance_changes
           (student_uuid, day, old_kind, new_kind, changed_by)
         SELECT student_uuid, $3::date, old_kind, kind, $5
         FROM input, checked WHERE ok
       ), removed AS (
         DELETE FROM public.absences a USING input i, checked
         WHERE ok AND i.kind = 'present'
           AND a.student_uuid = i.student_uuid AND a.day = $3::date
       ), saved AS (
         INSERT INTO public.absences
           (student_uuid, day, kind, reason, periods, updated_by)
         SELECT student_uuid, $3::date, kind, nullif(reason, ''),
           nullif(periods, '{}'), $5
         FROM input, checked WHERE ok AND kind <> 'present'
         ON CONFLICT (student_uuid, day) DO UPDATE SET
           kind = excluded.kind, reason = excluded.reason,
           periods = excluded.periods, updated_by = excluded.updated_by,
           updated_at = now()
       ), confirmed AS (
         INSERT INTO public.attendance_rolls
           (school_id, grade_level, day, teacher_id, saved_by)
         SELECT $1, $2, $3::date, $6::uuid, $5 FROM checked WHERE ok
         ON CONFLICT (school_id, grade_level, day, teacher_id) DO UPDATE SET
           saved_by = excluded.saved_by, saved_at = now()
       )
       SELECT ok FROM checked`,
      [
        schoolId,
        grade,
        day,
        JSON.stringify(
          changes.map((change) => ({
            ...change,
            reason: isExcused(change.kind) ? change.reason : "",
            periods:
              isPartDay(change.kind) && hasPeriods(grade) ? change.periods : [],
          })),
        ),
        user.username,
        teacherId,
      ],
    );
    if (!rows[0].ok) {
      return {
        error:
          "Someone else changed this list, or a student isn't enrolled that day. Reload the page and try again.",
      };
    }
    await logAccess(user, "Took attendance", {
      detail: `${schoolId}, grade ${grade}, ${day}: ${changes.length} changed`,
    });
  } catch (error) {
    const { code } = error as { code?: string };
    console.error("Saving attendance failed:", code ?? "no error code");
    return { error: "Couldn't save attendance. Please try again." };
  }

  revalidatePath("/dashboard", "layout");
  return null;
}

/** Loads the attendance chart after the user changes what it covers. */
export async function loadChart(input: ChartQuery): Promise<ChartResult> {
  const user = await getUser();
  if (!user) redirect("/");
  const allowed =
    !isFamily(user.group) &&
    can(user, "attendance") &&
    (await restrictChart(user, input));
  if (!allowed) return { error: "You don't have access to that." };
  return loadChartData(allowed, today());
}

export type CodesState = { message: string; isError: boolean } | null;

/** Saves the state's codes for a district and its schools. */
export async function saveCodes(
  districtId: string,
  _previous: CodesState,
  formData: FormData,
): Promise<CodesState> {
  const user = await getUser();
  if (!user) redirect("/");

  if (!can(user, "edit_schools")) {
    return { message: "You don't have permission to do that.", isError: true };
  }

  const codes: { id: string; code: string }[] = [];
  for (const [name, value] of formData) {
    if (name !== "district" && !name.startsWith("school:")) continue;
    const code = String(value).trim();
    if (code && !/^\d{7}$/.test(code)) {
      return { message: "Each code must be 7 digits.", isError: true };
    }
    codes.push({ id: name === "district" ? "" : name.slice(7), code });
  }
  try {
    await query(
      `WITH input AS (
         SELECT id, nullif(code, '') AS code
         FROM jsonb_to_recordset($2::jsonb) AS x(id text, code text)
       ), district AS (
         UPDATE public.districts d SET state_code = i.code
         FROM input i WHERE i.id = '' AND d.district_id = $1
       )
       UPDATE public.schools s SET state_code = i.code
       FROM input i WHERE s.school_id = i.id AND s.district_id = $1`,
      [districtId, JSON.stringify(codes)],
    );
  } catch (error) {
    const { code } = error as { code?: string };
    console.error("Saving state codes failed:", code ?? "no error code");
    return { message: "Couldn't save. Please try again.", isError: true };
  }
  await logAccess(user, "Edited state codes");
  revalidatePath("/dashboard/attendance", "layout");
  return { message: "Saved.", isError: false };
}
