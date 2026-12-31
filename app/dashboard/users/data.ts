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
  student_ids: string[];
  guardian_ids: string[];
  overrides: Settings;
  has_two_step: boolean;
  /** An exception for this person, though their group needs it. */
  skips_two_step: boolean;
  /** When it last changed, to notice if two admins edit at once. */
  version: string;
};

const columns = `user_id, username, full_name, email, group_name, is_active,
  school_ids, teacher_ids, student_ids, guardian_ids, overrides,
  mfa_at IS NOT NULL AS has_two_step, skips_two_step, updated_at::text AS version`;

export async function loadPeople() {
  const { rows } = await query<Person & { places: string | null }>(
    `SELECT ${columns}, CASE WHEN group_name IN ('student', 'parent') THEN (
       SELECT string_agg(s.first_name || ' ' || s.last_name, ', '
         ORDER BY s.first_name, s.last_name)
       FROM public.students s
       WHERE (group_name = 'student' AND s.id = ANY (student_ids))
         OR (group_name = 'parent' AND EXISTS (
           SELECT 1 FROM public.guardians g
           WHERE g.student_uuid = s.id AND g.can_view_records
             AND g.guardian_id = ANY (guardian_ids)))
     ) ELSE (
       SELECT string_agg(DISTINCT s.school_name, ', ' ORDER BY s.school_name)
       FROM public.schools s
       WHERE (group_name = 'office' AND s.school_id = ANY (school_ids))
         OR (group_name = 'teacher' AND s.school_id IN (
           SELECT t.school_id FROM public.teachers t
           WHERE t.teacher_id = ANY (teacher_ids)))
     ) END AS places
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

/** A student, or a guardian's entry for one student. */
export type FamilyChoice = Choice & { canView: boolean };

type FamilySearch = { ids: string[] } | { words: string[] };

/**
 * Finds students, or guardians by their own or their child's name or ID.
 * Names repeat, so each one comes with the student's ID and school.
 */
export async function loadFamilyChoices(
  group: "student" | "parent",
  search: FamilySearch,
) {
  const school = `(SELECT sc.school_name || ', grade ' || e.grade_level
    FROM public.enrollments e JOIN public.schools sc USING (school_id)
    WHERE e.student_uuid = s.id
    ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1)`;
  const choices =
    group === "student"
      ? `SELECT s.id::text AS value, s.first_name || ' ' || s.last_name AS label,
           concat_ws(' · ', 'ID ' || s.student_id, ${school}) AS place,
           true AS "canView",
           concat_ws(' ', s.first_name, s.last_name, s.student_id) AS words
         FROM public.students s`
      : `SELECT g.guardian_id AS value, g.first_name || ' ' || g.last_name AS label,
           concat_ws(' · ', concat(lower(coalesce(g.relationship, 'guardian')),
             ' of ', s.first_name, ' ', s.last_name), 'ID ' || s.student_id,
             ${school}) AS place,
           g.can_view_records AS "canView",
           concat_ws(' ', g.first_name, g.last_name, g.email,
             s.first_name, s.last_name, s.student_id) AS words
         FROM public.guardians g JOIN public.students s ON s.id = g.student_uuid`;
  const { rows } = await query<FamilyChoice>(
    `SELECT value, label, place, "canView" FROM (${choices}) c
     WHERE ${
       "ids" in search
         ? "value = ANY ($1::text[])"
         : `NOT EXISTS (SELECT 1 FROM unnest($1::text[]) w
              WHERE strpos(lower(words), lower(w)) = 0)`
     }
     ORDER BY label, place, value LIMIT 20`,
    ["ids" in search ? search.ids : search.words],
  );
  return rows;
}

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
