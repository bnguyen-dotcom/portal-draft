"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess, visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { hasPeriods } from "../../lib/attendance-kinds";
import { getUser, type User } from "../../lib/session";
import type { Bells } from "../calendar/days";
import type { SaveState } from "../grades/actions";
import { canChangeTimes } from "../schedules/access";
import { THIS_YEAR } from "../schedules/data";
import { gradesBetween, readRows, rowGrades, rowName } from "./bell-rows";

const failed = (message: string): SaveState => ({ message, isError: true });

/** Sets which periods meet each day at a school, and when. */
export async function saveBells(
  schoolId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!canChangeTimes(user) || typeof schoolId !== "string") {
    return failed("You can't change this school.");
  }
  const schedule = String(formData.get("schedule"));
  if (schedule !== "daily" && schedule !== "odd_even") {
    return failed("Choose which periods meet each day.");
  }
  if (formData.get("source") === "rows") {
    return saveRows(user, schoolId, formData, schedule);
  }
  const start = String(formData.get("start"));
  const minutes = Number(formData.get("minutes"));
  const passing = Number(formData.get("passing"));
  const lunch = Number(formData.get("lunch"));
  const lunchAfter = Number(formData.get("lunch_after"));
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) {
    return failed("Choose when the first class starts.");
  }
  if (!Number.isInteger(minutes) || minutes < 20 || minutes > 180) {
    return failed("Classes can last from 20 to 180 minutes.");
  }
  if (!Number.isInteger(passing) || passing < 0 || passing > 30) {
    return failed("There can be up to 30 minutes between classes.");
  }
  if (!Number.isInteger(lunch) || lunch < 0 || lunch > 90) {
    return failed("Lunch can last up to 90 minutes.");
  }
  if (!Number.isInteger(lunchAfter) || lunchAfter < 1 || lunchAfter > 12) {
    return failed("Choose which class lunch comes after.");
  }
  try {
    const params: unknown[] = [
      schoolId,
      schedule,
      start,
      minutes,
      passing,
      lunch,
      lunchAfter,
    ];
    const { rows } = await query(
      `UPDATE public.schools s SET bell_source = 'simple', bell_schedule = $2,
         first_class_at = $3::time, class_minutes = $4::smallint,
         passing_minutes = $5::smallint, lunch_minutes = $6::smallint,
         lunch_after = $7::smallint
       WHERE s.school_id = $1
         AND ${visibleSchools(user, "s.school_id", params)}
       RETURNING s.school_id`,
      params,
    );
    if (rows.length === 0) return failed("You can't change this school.");
    await logAccess(user, "Changed class times", {
      detail: `${schedule}, ${start}, ${minutes} minutes, ${passing} between, ${lunch} for lunch after class ${lunchAfter} at school ${schoolId}`,
    });
  } catch (error) {
    console.error(
      "Saving class times failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed("Couldn't save. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return { message: "Saved.", isError: false };
}

/** Sets the day in a school's elementary grades: class time, recess, lunch. */
export async function saveDayRows(
  schoolId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!canChangeTimes(user) || typeof schoolId !== "string") {
    return failed("You can't change this school.");
  }
  return saveRows(user, schoolId, formData, null);
}

/** Saves rows for periods, or for the elementary day without a `schedule`. */
async function saveRows(
  user: User,
  schoolId: string,
  formData: FormData,
  schedule: Bells["bell_schedule"] | null,
): Promise<SaveState> {
  let message = "Saved.";
  try {
    const params: unknown[] = [schoolId];
    const { rows: schools } = await query<{
      lowest_grade: string | null;
      highest_grade: string | null;
      periods: number[];
    }>(
      `SELECT lowest_grade, highest_grade, ARRAY(
         SELECT DISTINCT c.period FROM public.classes c
         WHERE c.school_id = s.school_id AND c.school_year = ${THIS_YEAR}
           AND c.period IS NOT NULL ORDER BY c.period
       ) AS periods
       FROM public.schools s
       WHERE s.school_id = $1
         AND ${visibleSchools(user, "s.school_id", params)}`,
      params,
    );
    if (schools.length === 0) return failed("You can't change this school.");
    const [{ lowest_grade, highest_grade, periods }] = schools;
    const grades = gradesBetween(lowest_grade, highest_grade).filter(
      (grade) => hasPeriods(grade) === (schedule !== null),
    );
    if (grades.length === 0)
      return failed("This school doesn't have those grades.");
    const { rows, problem } = readRows(
      String(formData.get("rows")),
      grades,
      schedule,
    );
    if (problem !== undefined) return failed(problem);
    if (schedule && !rows.some(({ period }) => period !== null)) {
      return failed("Add at least one period.");
    }

    await query(
      schedule
        ? `UPDATE public.schools SET bell_source = 'rows',
             period_rows = $2::jsonb, bell_schedule = $3 WHERE school_id = $1`
        : "UPDATE public.schools SET day_rows = $2::jsonb WHERE school_id = $1",
      [schoolId, JSON.stringify(rows), ...(schedule ? [schedule] : [])],
    );
    await logAccess(user, "Changed class times", {
      detail: `${schedule ?? "elementary day"} at school ${schoolId}: ${
        rows
          .map((row) =>
            [`${rowName(row)} ${row.start}-${row.end}`, rowGrades(row)]
              .filter(Boolean)
              .join(" "),
          )
          .join(", ") || "no times"
      }`,
    });
    const missing = schedule
      ? periods.filter((period) => !rows.some((row) => row.period === period))
      : [];
    if (missing.length > 0) {
      message = `Saved. There are also classes in period ${missing.join(", ")}, which has no row, so calendars won't show a time for them.`;
    }
  } catch (error) {
    console.error(
      "Saving rows of times failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed("Couldn't save. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return { message, isError: false };
}
