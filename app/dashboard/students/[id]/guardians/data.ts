import { visibleStudents } from "../../../../lib/access";
import { query } from "../../../../lib/db";
import { can, type User } from "../../../../lib/session";
import { guardianDetails } from "./rules";

export type Guardian = {
  guardian_id: string;
  first_name: string;
  last_name: string;
  relationship: string | null;
  phone: string | null;
  email: string | null;
  preferred_language: string | null;
  is_primary: boolean;
  can_pick_up: boolean;
  can_view_records: boolean;
};

export type Values = Record<string, string | boolean | null>;

/** SQL for what the history keeps about a guardian. */
export const guardianValues = (table: string) =>
  `jsonb_build_object(${guardianDetails
    .map(({ name }) => `'${name}', ${table}.${name}`)
    .join(", ")})`;

/** A guardian to edit, or undefined if this person may not. */
export async function findGuardian(
  user: User,
  studentId: string,
  guardianId: string,
) {
  if (!can(user, "edit_students")) return undefined;
  const params: unknown[] = [guardianId, studentId];
  // updated_at is read as text because a JavaScript Date would round it.
  const { rows } = await query<
    Guardian & { student: string; version: string; accounts: string[] }
  >(
    `SELECT g.*, g.updated_at::text AS version,
       s.first_name || ' ' || s.last_name AS student,
       ARRAY(SELECT u.username FROM public.portal_users u
         WHERE u.group_name = 'parent' AND g.guardian_id = ANY (u.guardian_ids)
         ORDER BY u.username) AS accounts
     FROM public.guardians g JOIN public.students s ON s.id = g.student_uuid
     WHERE g.guardian_id = $1 AND g.student_uuid = $2::uuid
       AND ${visibleStudents(user, "s.id", params)}`,
    params,
  );
  return rows[0];
}

/**
 * The same person's entries for other children this user may see: the ones on
 * the same portal account, or with the same name and email or phone.
 */
export async function loadSiblings(user: User, guardianId: string) {
  const params: unknown[] = [guardianId];
  const { rows } = await query<{
    guardian_id: string;
    student_uuid: string;
    student: string;
    can_view_records: boolean;
  }>(
    `SELECT o.guardian_id, o.student_uuid, o.can_view_records,
       s.first_name || ' ' || s.last_name AS student
     FROM public.guardians g
     JOIN public.guardians o ON o.student_uuid <> g.student_uuid
     JOIN public.students s ON s.id = o.student_uuid
     WHERE g.guardian_id = $1 AND (
       EXISTS (SELECT 1 FROM public.portal_users u
         WHERE u.group_name = 'parent'
           AND u.guardian_ids @> ARRAY[g.guardian_id, o.guardian_id])
       OR (lower(o.first_name) = lower(g.first_name)
         AND lower(o.last_name) = lower(g.last_name)
         AND (lower(o.email) = lower(g.email) OR o.phone = g.phone)))
       AND ${visibleStudents(user, "s.id", params)}
     ORDER BY student, o.guardian_id`,
    params,
  );
  return rows;
}

const changedAt = `to_char(changed_at AT TIME ZONE 'America/Los_Angeles',
  'YYYY-MM-DD HH24:MI') AS changed_at`;

export async function loadChanges(studentId: string, guardianId: string) {
  const { rows } = await query<{
    change_id: string;
    old_values: Values;
    new_values: Values;
    reason: string | null;
    changed_by: string;
    changed_at: string;
  }>(
    `SELECT change_id, old_values, new_values, reason, changed_by, ${changedAt}
     FROM public.guardian_changes
     WHERE student_uuid = $1 AND guardian_id = $2 AND new_values IS NOT NULL
     ORDER BY change_id DESC`,
    [studentId, guardianId],
  );
  return rows;
}

/** The guardians who were removed from a student, for people who can edit. */
export async function loadRemoved(user: User, studentId: string) {
  if (!can(user, "edit_students")) return [];
  const { rows } = await query<{
    change_id: string;
    name: string;
    relationship: string | null;
    changed_by: string;
    changed_at: string;
  }>(
    `SELECT change_id, changed_by, ${changedAt},
       concat_ws(' ', old_values ->> 'first_name', old_values ->> 'last_name')
         AS name, old_values ->> 'relationship' AS relationship
     FROM public.guardian_changes
     WHERE student_uuid = $1 AND new_values IS NULL
     ORDER BY change_id DESC`,
    [studentId],
  );
  return rows;
}

/** A student has one primary guardian, so choosing one replaces the last. */
export async function keepOnePrimary(guardianId: string, username: string) {
  await query(
    `WITH old AS MATERIALIZED (
       SELECT o.* FROM public.guardians o
       JOIN public.guardians g ON g.student_uuid = o.student_uuid
       WHERE g.guardian_id = $1::text AND g.is_primary
         AND o.guardian_id <> g.guardian_id AND o.is_primary
       FOR UPDATE OF o
     ), saved AS (
       UPDATE public.guardians g SET is_primary = false, updated_by = $2::text
       FROM old WHERE g.guardian_id = old.guardian_id
       RETURNING g.*
     )
     INSERT INTO public.guardian_changes
       (guardian_id, student_uuid, old_values, new_values, reason, changed_by)
     SELECT o.guardian_id, o.student_uuid, ${guardianValues("o")},
       ${guardianValues("n")}, 'Another guardian became primary', $2::text
     FROM old o JOIN saved n USING (guardian_id)`,
    [guardianId, username],
  );
}
