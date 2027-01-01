import { visibleSchools, visibleStudents } from "../../lib/access";
import { query } from "../../lib/db";
import {
  type Group,
  groups,
  isFamily,
  permissions,
} from "../../lib/permissions";
import type { User } from "../../lib/session";

const staff = (Object.keys(groups) as Group[]).filter(
  (group) => !isFamily(group),
);
const CURRENT_YEAR = "(SELECT max(school_year) FROM public.classes)";

/** SQL for the students someone is, or is a parent of. `p` is their account. */
const kids = `(
  SELECT unnest(p.student_ids) AS id WHERE p.group_name = 'student'
  UNION ALL
  SELECT g.student_uuid FROM public.guardians g
  WHERE p.group_name = 'parent' AND g.can_view_records
    AND g.guardian_id = ANY (p.guardian_ids))`;

const currentSchool = (student: string) => `(
  SELECT e.school_id FROM public.enrollments e WHERE e.student_uuid = ${student}
  ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1)`;

/**
 * An SQL condition that's true for the accounts this person may write to. The
 * query calls public.portal_users `p`. Staff reach all staff, and the families
 * whose records they see. Families only reach their teachers and school office.
 */
export function reachable(user: User, params: unknown[]) {
  params.push(user.id, permissions.messages.defaults);
  const usesMessages = `p.is_active AND p.user_id <> $${params.length - 1}
    AND p.group_name IS NOT NULL AND (p.group_name = 'admin' OR coalesce(
      (p.overrides ->> 'messages')::boolean,
      (SELECT o.allowed FROM public.group_permissions o
        WHERE o.group_name = p.group_name AND o.permission = 'messages'),
      p.group_name = ANY ($${params.length}::text[])))`;
  if (!user.group) return "FALSE";
  if (isFamily(user.group)) {
    return `(${usesMessages} AND EXISTS (
      SELECT 1 FROM public.students m
      WHERE ${visibleStudents(user, "m.id", params)} AND (
        (p.group_name = 'teacher' AND EXISTS (
          SELECT 1 FROM public.student_classes sc
          JOIN public.classes c USING (class_id)
          WHERE sc.student_uuid = m.id AND sc.left_on IS NULL
            AND c.school_year = ${CURRENT_YEAR}
            AND c.teacher_id = ANY (p.teacher_ids)))
        OR (p.group_name = 'office'
          AND ${currentSchool("m.id")} = ANY (p.school_ids)))))`;
  }
  if (user.scope.type === "all") return `(${usesMessages})`;
  params.push(staff);
  return `(${usesMessages} AND (p.group_name = ANY ($${params.length}::text[])
    OR EXISTS (SELECT 1 FROM ${kids} k
      WHERE ${visibleStudents(user, "k.id", params)})))`;
}

export type Target = { value: string; label: string; place: string };
type School = { school_id: string; school_name: string };

/** The groups this person can write to at once. Families have none. */
export async function loadTargets(user: User): Promise<Target[]> {
  if (!user.group || isFamily(user.group)) return [];
  const { scope } = user;
  const targets: Target[] = [];
  if (scope.type === "all") {
    const place = "Everyone in the portal";
    targets.push(
      { value: "group:teacher", label: "All teachers", place },
      { value: "group:office", label: "All school offices", place },
      { value: "group:parent", label: "All parents", place },
      { value: "group:student", label: "All students", place },
    );
  }
  targets.push({
    value: "group:district",
    label: "All district staff",
    place: "District",
  });
  if (scope.type === "classes") {
    const place = "Your classes";
    const { rows } = await query<{ class_id: string; name: string }>(
      `SELECT class_id::text, course_name || ', period ' || period AS name
       FROM public.classes
       WHERE teacher_id = ANY ($1::uuid[]) AND period IS NOT NULL
         AND school_year = ${CURRENT_YEAR}
       ORDER BY period, course_name`,
      [scope.teacherIds],
    );
    targets.push(
      { value: "group:student", label: "All my students", place },
      { value: "group:parent", label: "All my students' parents", place },
      ...rows.flatMap(({ class_id, name }) => [
        {
          value: `class:${class_id}:student`,
          label: `Students in ${name}`,
          place,
        },
        {
          value: `class:${class_id}:parent`,
          label: `Parents of ${name}`,
          place,
        },
      ]),
    );
  }
  const params: unknown[] = [];
  const { rows: schools } = await query<School>(
    `SELECT s.school_id, s.school_name FROM public.schools s
     WHERE ${visibleSchools(user, "s.school_id", params)}
     ORDER BY s.school_name`,
    params,
  );
  for (const { school_id, school_name } of schools) {
    const add = (group: Group, label: string) =>
      targets.push({
        value: `school:${group}:${school_id}`,
        label: `${label} at ${school_name}`,
        place: school_name,
      });
    add("teacher", "Teachers");
    add("office", "Office staff");
    // Teachers write to their own students' families instead.
    if (scope.type !== "classes") {
      add("parent", "Parents");
      add("student", "Students");
    }
  }
  return targets;
}

/** SQL for the accounts in a target, which must come from loadTargets. */
export function inTarget(value: string, params: unknown[]) {
  const [kind, second, ...rest] = value.split(":");
  const third = rest.join(":");
  const add = (param: string) => `$${params.push(param)}::text`;
  if (kind === "group") return `p.group_name = ${add(second)}`;
  if (kind === "class") {
    return `(p.group_name = ${add(third)} AND EXISTS (
      SELECT 1 FROM ${kids} k JOIN public.student_classes sc
        ON sc.student_uuid = k.id
      WHERE sc.left_on IS NULL AND sc.class_id = ${add(second)}::bigint))`;
  }
  const school = add(third);
  return `(p.group_name = ${add(second)} AND CASE p.group_name
    WHEN 'teacher' THEN EXISTS (SELECT 1 FROM public.teachers t
      WHERE t.teacher_id = ANY (p.teacher_ids) AND t.is_active
        AND t.school_id = ${school})
    WHEN 'office' THEN ${school} = ANY (p.school_ids)
    ELSE EXISTS (SELECT 1 FROM ${kids} k
      WHERE ${currentSchool("k.id")} = ${school}) END)`;
}

export type Contact = { id: string; name: string; detail: string };

/** SQL for how someone is shown: their name and what they are. */
export const nameOf = (table: string) =>
  `coalesce(${table}.full_name, ${table}.username)`;

/** People to write to whose name matches, for the box on a new message. */
export async function findContacts(user: User, text: string, ids?: string[]) {
  const params: unknown[] = [];
  const conditions = [reachable(user, params)];
  if (ids) conditions.push(`p.user_id = ANY ($${params.push(ids)}::text[])`);
  for (const word of text.trim().split(/\s+/).filter(Boolean).slice(0, 5)) {
    // strpos rather than LIKE, so % and _ are ordinary characters.
    conditions.push(`strpos(lower(${nameOf("p")} || ' ' || p.username || ' '
      || p.group_name), lower($${params.push(word.slice(0, 60))}::text)) > 0`);
  }
  const { rows } = await query<{
    id: string;
    name: string;
    group_name: Group;
    about: string | null;
  }>(
    `SELECT p.user_id AS id, ${nameOf("p")} AS name, p.group_name,
       CASE p.group_name
         WHEN 'parent' THEN (
           SELECT string_agg(s.first_name || ' ' || s.last_name, ', '
             ORDER BY s.first_name)
           FROM ${kids} k JOIN public.students s ON s.id = k.id
           WHERE ${visibleStudents(user, "s.id", params)})
         WHEN 'teacher' THEN (
           SELECT string_agg(DISTINCT s.school_name, ', ')
           FROM public.teachers t JOIN public.schools s USING (school_id)
           WHERE t.teacher_id = ANY (p.teacher_ids))
         WHEN 'office' THEN (
           SELECT string_agg(s.school_name, ', ' ORDER BY s.school_name)
           FROM public.schools s WHERE s.school_id = ANY (p.school_ids))
       END AS about
     FROM public.portal_users p
     WHERE ${conditions.join(" AND ")}
     ORDER BY lower(${nameOf("p")}), p.user_id LIMIT ${ids ? ids.length : 20}`,
    params,
  );
  return rows.map(({ id, name, group_name, about }): Contact => ({
    id,
    name,
    detail: [groups[group_name].label, about]
      .filter(Boolean)
      .join(group_name === "parent" ? " of " : " · "),
  }));
}
