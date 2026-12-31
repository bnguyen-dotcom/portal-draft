"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess, visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { getUser } from "../../lib/session";
import type { SaveState } from "../grades/actions";
import { canChangeTimes } from "../schedules/access";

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
  const start = String(formData.get("start"));
  const minutes = Number(formData.get("minutes"));
  const passing = Number(formData.get("passing"));
  const lunch = Number(formData.get("lunch"));
  const lunchAfter = Number(formData.get("lunch_after"));
  if (schedule !== "daily" && schedule !== "odd_even") {
    return failed("Choose which periods meet each day.");
  }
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
      `UPDATE public.schools s SET bell_schedule = $2,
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
