"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess } from "../../../../lib/access";
import { query } from "../../../../lib/db";
import { today } from "../../../../lib/school-calendar";
import { getUser } from "../../../../lib/session";
import { isUuid } from "../../../../lib/uuid";
import type { FormState } from "../../../actions";
import { isDay } from "../../../lists/table-state";
import { parseForm } from "../../../parse-form";
import { schoolYearOf } from "../../../schedules/next-year/school-year";
import { findEnrollment } from "./data";
import { COMPLETED, enrollmentFields, exitReasons } from "./rules";

const NOT_ALLOWED = "You don't have permission to change this enrollment.";
const CHANGED =
  "This enrollment changed since you opened it. Reload the page and try again.";

/** What a correction keeps in the history. */
const values = (table: string) => `jsonb_build_object(
  'entry_date', ${table}.entry_date, 'grade_level', ${table}.grade_level,
  'exit_date', ${table}.exit_date, 'exit_reason', ${table}.exit_reason)`;

/**
 * Saves a correction to an enrollment. Ending one also ends the student's
 * classes there and changes their status, and clearing the last day undoes
 * both. `version` stops one person from overwriting another's changes.
 */
export async function updateEnrollment(
  studentId: string,
  enrollmentId: string,
  version: string,
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getUser();
  if (!user) redirect("/");
  const fail = (error: string, shown = previous.values): FormState => ({
    error,
    values: shown,
    attempt: previous.attempt + 1,
  });
  if (!isUuid(String(studentId))) return fail(NOT_ALLOWED);

  try {
    const current = await findEnrollment(user, studentId, String(enrollmentId));
    if (!current) return fail(NOT_ALLOWED);
    const parsed = parseForm(enrollmentFields(current), formData);
    const failed = (error: string) => fail(error, parsed.values);
    if (parsed.error) return failed(parsed.error);
    const { entry_date, exit_date, exit_reason, grade_level } = parsed.values;
    if (!isDay(entry_date) || (exit_date && !isDay(exit_date))) {
      return failed("One of the dates isn't valid.");
    }
    if (schoolYearOf(entry_date) !== current.school_year) {
      return failed(
        `The first day needs to be in the ${current.school_year} school year.`,
      );
    }
    if (exit_date && exit_date < entry_date) {
      return failed("The last day can't be before the first day.");
    }
    if (exit_date && exit_date > today()) {
      return failed(
        "The last day can't be in the future. Their classes end when you save this, so come back on their last day.",
      );
    }
    if (exit_date && schoolYearOf(exit_date) !== current.school_year) {
      return failed(
        `The last day needs to be in the ${current.school_year} school year.`,
      );
    }
    if (!exit_date && exit_reason) {
      return failed("Enter their last day, or clear why they left.");
    }
    if (exit_date && !exit_reason) return failed("Choose why they left.");

    // One statement, so the enrollment, classes, status and history agree.
    const { rows } = await query<{ saved: number }>(
      `WITH old AS MATERIALIZED (
         SELECT * FROM public.enrollments
         WHERE enrollment_id = $1::text AND updated_at = $2::timestamptz
         FOR UPDATE
       ), saved AS (
         UPDATE public.enrollments e SET entry_date = $3::date,
           grade_level = $4::text, exit_date = nullif($5::text, '')::date,
           exit_reason = nullif($6::text, ''), updated_by = $7::text
         FROM old WHERE e.enrollment_id = old.enrollment_id
         RETURNING e.*
       ), before AS MATERIALIZED (
         -- The classes that ended the last time this enrollment did.
         SELECT class_ids FROM public.enrollment_changes
         WHERE enrollment_id = $1::text ORDER BY change_id DESC LIMIT 1
       ), affected AS MATERIALIZED (
         SELECT g.student_uuid, g.class_id,
           CASE WHEN n.exit_date IS NULL OR n.exit_reason = $8::text THEN NULL
             ELSE n.exit_date END AS left_on
         FROM old o JOIN saved n USING (enrollment_id)
         JOIN public.student_classes g ON g.student_uuid = o.student_uuid
         JOIN public.classes c ON c.class_id = g.class_id
           AND c.school_id = o.school_id AND c.school_year = o.school_year
         WHERE (o.exit_date, o.exit_reason)
             IS DISTINCT FROM (n.exit_date, n.exit_reason)
           AND (g.left_on IS NULL OR (
             -- Not the ones they had already left for another class.
             g.left_on = o.exit_date AND (NOT EXISTS (SELECT 1 FROM before)
               OR g.class_id = ANY (SELECT unnest(class_ids) FROM before))))
       ), moved AS (
         UPDATE public.student_classes g SET left_on = a.left_on
         FROM affected a WHERE g.student_uuid = a.student_uuid
           AND g.class_id = a.class_id
       ), status AS (
         UPDATE public.students s SET status = $9::text, updated_by = $7::text
         FROM old o JOIN saved n USING (enrollment_id)
         WHERE s.id = o.student_uuid AND $9::text <> '' AND s.status <> $9::text
           AND (o.exit_date, o.exit_reason)
             IS DISTINCT FROM (n.exit_date, n.exit_reason)
           -- Only their latest enrollment says what they're doing now.
           AND NOT EXISTS (SELECT 1 FROM public.enrollments later
             WHERE later.student_uuid = o.student_uuid
               AND later.enrollment_id <> o.enrollment_id
               AND later.entry_date > n.entry_date)
       ), logged AS (
         INSERT INTO public.enrollment_changes (enrollment_id, student_uuid,
           old_values, new_values, class_ids, changed_by)
         SELECT o.enrollment_id, o.student_uuid, ${values("o")}, ${values("n")},
           CASE WHEN (o.exit_date, o.exit_reason)
               IS NOT DISTINCT FROM (n.exit_date, n.exit_reason)
             THEN coalesce((SELECT class_ids FROM before), ARRAY(
               SELECT g.class_id FROM public.student_classes g
               JOIN public.classes c USING (class_id)
               WHERE g.student_uuid = o.student_uuid
                 AND c.school_id = o.school_id
                 AND c.school_year = o.school_year
                 AND g.left_on = o.exit_date))
             ELSE ARRAY(SELECT class_id FROM affected
               WHERE left_on IS NOT NULL) END,
           $7::text
         FROM old o JOIN saved n USING (enrollment_id)
         WHERE ${values("o")} <> ${values("n")}
       )
       SELECT count(*)::int AS saved FROM saved`,
      [
        enrollmentId,
        version,
        entry_date,
        grade_level,
        exit_date,
        exit_reason,
        user.username,
        COMPLETED,
        exit_date ? (exitReasons[exit_reason] ?? "") : "Active",
      ],
    );
    if (rows[0].saved === 0) return failed(CHANGED);
    await logAccess(
      user,
      exit_date && !current.exit_date
        ? "Ended enrollment"
        : "Edited enrollment",
      { studentId, detail: `${current.school_name}, ${current.school_year}` },
    );
  } catch (error) {
    const { code } = error as { code?: string };
    console.error("Updating an enrollment failed:", code ?? "no error code");
    return fail(
      code === "23P01"
        ? "Those dates overlap another enrollment. Check this student's other enrollments."
        : "Couldn't save. Please try again.",
      Object.fromEntries(
        Object.keys(previous.values).map((name) => [
          name,
          String(formData.get(name) ?? ""),
        ]),
      ),
    );
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/students/${studentId}/profile`);
}

/** Removes an enrollment added by mistake, if nothing depends on it yet. */
export async function removeEnrollment(
  studentId: string,
  enrollmentId: string,
): Promise<{ error: string } | null> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!isUuid(String(studentId))) return { error: NOT_ALLOWED };
  try {
    const current = await findEnrollment(user, studentId, String(enrollmentId));
    if (!current) return { error: NOT_ALLOWED };
    const { rows } = await query<{ removed: number }>(
      `WITH removed AS (
         DELETE FROM public.enrollments e
         WHERE e.enrollment_id = $1::text AND e.updated_at = $2::timestamptz
           AND NOT EXISTS (
             SELECT 1 FROM public.student_classes g
             JOIN public.classes c USING (class_id)
             WHERE g.student_uuid = e.student_uuid
               AND c.school_id = e.school_id AND c.school_year = e.school_year)
           AND NOT EXISTS (
             SELECT 1 FROM public.absences a
             WHERE a.student_uuid = e.student_uuid
               AND a.day BETWEEN e.entry_date
                 AND coalesce(e.exit_date, 'infinity'))
         RETURNING e.*
       ), logged AS (
         INSERT INTO public.enrollment_changes
           (enrollment_id, student_uuid, old_values, changed_by)
         SELECT enrollment_id, student_uuid, ${values("removed")}
           || jsonb_build_object('school_id', school_id,
             'school_year', school_year), $3::text
         FROM removed
       )
       SELECT count(*)::int AS removed FROM removed`,
      [enrollmentId, current.version, user.username],
    );
    if (rows[0].removed === 0) {
      return {
        error:
          "This enrollment has classes or attendance, so it can't be removed. Enter their last day instead.",
      };
    }
    await logAccess(user, "Removed enrollment", {
      studentId,
      detail: `${current.school_name}, ${current.school_year}`,
    });
  } catch (error) {
    const { code } = error as { code?: string };
    console.error("Removing an enrollment failed:", code ?? "no error code");
    return { error: "Couldn't remove it. Please try again." };
  }
  revalidatePath("/dashboard", "layout");
  // Without it, the student may not be at this person's school any more.
  redirect("/dashboard/students");
}
