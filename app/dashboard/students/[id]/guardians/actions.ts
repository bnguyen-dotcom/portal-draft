"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess } from "../../../../lib/access";
import { query } from "../../../../lib/db";
import { getUser } from "../../../../lib/session";
import { isUuid } from "../../../../lib/uuid";
import type { FormState } from "../../../actions";
import { parseForm } from "../../../parse-form";
import { findGuardian, guardianValues, keepOnePrimary } from "./data";
import { guardianDetails, guardianFields } from "./rules";

const NOT_ALLOWED = "You don't have permission to change this guardian.";
const CHANGED =
  "This guardian changed since you opened the page. Reload it and try again.";

/**
 * Saves changes to a guardian. Access to records is checked each time a parent
 * opens a page, so turning it off works right away. `version` stops one person
 * from overwriting another's changes.
 */
export async function updateGuardian(
  studentId: string,
  guardianId: string,
  version: string,
  previous: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getUser();
  if (!user) redirect("/");
  const { values, columns, error } = parseForm(guardianFields, formData);
  const fail = (message: string): FormState => ({
    error: message,
    values,
    attempt: previous.attempt + 1,
  });
  if (!isUuid(String(studentId))) return fail(NOT_ALLOWED);

  try {
    const current = await findGuardian(user, studentId, String(guardianId));
    if (!current) return fail(NOT_ALLOWED);
    if (error) return fail(error);
    const isTurnedOff = current.can_view_records && !columns.can_view_records;
    if (isTurnedOff && !columns.reason) {
      return fail("Enter a reason for turning off their access to records.");
    }

    // Column names come from forms.ts, never from the request.
    const params: unknown[] = [
      guardianId,
      version,
      user.username,
      columns.reason,
    ];
    const assignments = guardianDetails
      .map(({ name }) => `${name} = $${params.push(columns[name])}`)
      .join(", ");
    const { rows } = await query<{ saved: number }>(
      `WITH old AS MATERIALIZED (
         SELECT * FROM public.guardians
         WHERE guardian_id = $1::text AND updated_at = $2::timestamptz
         FOR UPDATE
       ), saved AS (
         UPDATE public.guardians g SET ${assignments}, updated_by = $3::text
         FROM old WHERE g.guardian_id = old.guardian_id
         RETURNING g.*
       ), logged AS (
         INSERT INTO public.guardian_changes (guardian_id, student_uuid,
           old_values, new_values, reason, changed_by)
         SELECT o.guardian_id, o.student_uuid, ${guardianValues("o")},
           ${guardianValues("n")}, $4::text, $3::text
         FROM old o JOIN saved n USING (guardian_id)
         WHERE ${guardianValues("o")} <> ${guardianValues("n")}
       )
       SELECT count(*)::int AS saved FROM saved`,
      params,
    );
    if (rows[0].saved === 0) return fail(CHANGED);
    await logAccess(
      user,
      isTurnedOff
        ? "Turned off guardian access"
        : columns.can_view_records && !current.can_view_records
          ? "Turned on guardian access"
          : "Edited guardian",
      { studentId, detail: `${values.first_name} ${values.last_name}` },
    );
    if (columns.is_primary) await keepOnePrimary(guardianId, user.username);
  } catch (caught) {
    // Log the code only: the full error can contain personal details.
    const { code } = caught as { code?: string };
    console.error("Updating a guardian failed:", code ?? "no error code");
    return fail("Couldn't save. Please try again.");
  }

  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/students/${studentId}/profile`);
}

/**
 * Removes a guardian from one student, and from any parent account linked to
 * them. The history keeps what was removed.
 */
export async function removeGuardian(
  studentId: string,
  guardianId: string,
  version: string,
): Promise<{ error: string } | null> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!isUuid(String(studentId))) return { error: NOT_ALLOWED };
  try {
    const current = await findGuardian(user, studentId, String(guardianId));
    if (!current) return { error: NOT_ALLOWED };
    const { rows } = await query<{ removed: number }>(
      `WITH removed AS (
         DELETE FROM public.guardians g
         WHERE g.guardian_id = $1::text AND g.updated_at = $2::timestamptz
         RETURNING g.*
       ), unlinked AS (
         UPDATE public.portal_users u SET updated_at = now(),
           guardian_ids = array_remove(u.guardian_ids, r.guardian_id)
         FROM removed r WHERE r.guardian_id = ANY (u.guardian_ids)
       ), logged AS (
         INSERT INTO public.guardian_changes
           (guardian_id, student_uuid, old_values, changed_by)
         SELECT r.guardian_id, r.student_uuid, ${guardianValues("r")}, $3::text
         FROM removed r
       )
       SELECT count(*)::int AS removed FROM removed`,
      [guardianId, version, user.username],
    );
    if (rows[0].removed === 0) return { error: CHANGED };
    await logAccess(user, "Removed guardian", {
      studentId,
      detail: [
        `${current.first_name} ${current.last_name}`,
        ...current.accounts.map((account) => `unlinked ${account}`),
      ].join(", "),
    });
  } catch (caught) {
    const { code } = caught as { code?: string };
    console.error("Removing a guardian failed:", code ?? "no error code");
    return { error: "Couldn't remove them. Please try again." };
  }
  revalidatePath("/dashboard", "layout");
  redirect(`/dashboard/students/${studentId}/profile`);
}
