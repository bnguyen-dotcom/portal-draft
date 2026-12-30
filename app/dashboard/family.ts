import { visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import type { User } from "../lib/session";

export type Child = {
  id: string;
  first_name: string;
  last_name: string;
  school: string | null;
};

/** The students a family account may see: the student, or their children. */
export async function loadChildren(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<Child>(
    `SELECT s.id, s.first_name, s.last_name, (
       SELECT sc.school_name || ' · ' || CASE e.grade_level
         WHEN 'K' THEN 'Kindergarten' ELSE 'Grade ' || e.grade_level END
       FROM public.enrollments e JOIN public.schools sc USING (school_id)
       WHERE e.student_uuid = s.id
       ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1
     ) AS school
     FROM public.students s WHERE ${visibleStudents(user, "s.id", params)}
     ORDER BY s.first_name, s.last_name, s.id`,
    params,
  );
  return rows;
}
