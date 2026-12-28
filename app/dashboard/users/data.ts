import { query } from "../../lib/db";
import type { Group, Settings } from "../../lib/permissions";

export type Person = {
  user_id: string;
  username: string;
  full_name: string | null;
  email: string | null;
  group_name: Group | null;
  is_active: boolean;
  school_ids: string[];
  teacher_ids: string[];
  overrides: Settings;
  /** When it last changed, to notice if two admins edit at once. */
  version: string;
};

const columns = `user_id, username, full_name, email, group_name, is_active,
  school_ids, teacher_ids, overrides, updated_at::text AS version`;

export async function loadPeople() {
  const { rows } = await query<Person & { places: string | null }>(
    `SELECT ${columns}, (
       SELECT string_agg(DISTINCT s.school_name, ', ' ORDER BY s.school_name)
       FROM public.schools s
       WHERE (group_name = 'office' AND s.school_id = ANY (school_ids))
         OR (group_name = 'teacher' AND s.school_id IN (
           SELECT t.school_id FROM public.teachers t
           WHERE t.teacher_id = ANY (teacher_ids)))
     ) AS places
     FROM public.portal_users
     ORDER BY lower(coalesce(full_name, username)), user_id`,
  );
  return rows;
}

export async function loadPerson(id: string) {
  const { rows } = await query<Person>(
    `SELECT ${columns} FROM public.portal_users WHERE user_id = $1`,
    [id],
  );
  return rows[0];
}

/** Every saved group setting, such as { teacher: { documents: true } }. */
export async function loadGroupSettings() {
  const { rows } = await query<{ group_name: Group; settings: Settings }>(
    `SELECT group_name, jsonb_object_agg(permission, allowed) AS settings
     FROM public.group_permissions GROUP BY group_name`,
  );
  return Object.fromEntries(
    rows.map((row) => [row.group_name, row.settings]),
  ) as Partial<Record<Group, Settings>>;
}

export type Choice = { value: string; label: string; place?: string };

export async function loadPlaces() {
  const [schools, teachers] = await Promise.all([
    query<Choice>(
      `SELECT school_id AS value, school_name AS label
       FROM public.schools ORDER BY school_name, school_id`,
    ),
    query<Choice>(
      `SELECT t.teacher_id AS value, t.last_name || ', ' || t.first_name AS label,
         s.school_name AS place
       FROM public.teachers t JOIN public.schools s USING (school_id)
       WHERE t.is_active
       ORDER BY s.school_name, t.last_name, t.first_name, t.teacher_id`,
    ),
  ]);
  return { schools: schools.rows, teachers: teachers.rows };
}
