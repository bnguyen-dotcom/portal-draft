import { visibleSchools, visibleStudents } from "../../../../lib/access";
import { query } from "../../../../lib/db";
import { can, type User } from "../../../../lib/session";
import { THIS_YEAR } from "../../../schedules/data";

export type Enrollment = {
  enrollment_id: string;
  student_uuid: string;
  student: string;
  school_name: string;
  school_year: string;
  grade_level: string;
  entry_date: string;
  exit_date: string | null;
  exit_reason: string | null;
  is_past: boolean;
  version: string;
};

/**
 * An SQL condition for the enrollments (e) someone may correct: the ones at
 * their schools. Earlier years have been reported to the state already, so
 * those are only for people who see the whole district.
 */
export function editableEnrollments(user: User, params: unknown[]) {
  if (!can(user, "edit_students")) return "FALSE";
  return `${visibleStudents(user, "e.student_uuid", params)}
    AND ${visibleSchools(user, "e.school_id", params)}
    ${user.scope.type === "all" ? "" : `AND e.school_year >= ${THIS_YEAR}`}`;
}

/** An enrollment to correct, or undefined if this person may not. */
export async function findEnrollment(
  user: User,
  studentId: string,
  enrollmentId: string,
) {
  const params: unknown[] = [enrollmentId, studentId];
  // updated_at is read as text because a JavaScript Date would round it.
  const { rows } = await query<Enrollment>(
    `SELECT e.*, e.updated_at::text AS version, sc.school_name,
       s.first_name || ' ' || s.last_name AS student,
       e.school_year < ${THIS_YEAR} AS is_past
     FROM public.enrollments e JOIN public.schools sc USING (school_id)
     JOIN public.students s ON s.id = e.student_uuid
     WHERE e.enrollment_id = $1 AND e.student_uuid = $2::uuid
       AND ${editableEnrollments(user, params)}`,
    params,
  );
  return rows[0];
}

/** The enrollments of a student that this person may correct. */
export async function loadEditable(user: User, studentId: string) {
  const params: unknown[] = [studentId];
  const { rows } = await query<{ enrollment_id: string }>(
    `SELECT e.enrollment_id FROM public.enrollments e
     WHERE e.student_uuid = $1 AND ${editableEnrollments(user, params)}`,
    params,
  );
  return new Set(rows.map(({ enrollment_id }) => enrollment_id));
}

export type Values = Record<string, string | null>;

export async function loadChanges(enrollmentId: string) {
  const { rows } = await query<{
    change_id: string;
    old_values: Values;
    new_values: Values;
    changed_by: string;
    changed_at: string;
  }>(
    `SELECT change_id, old_values, new_values, changed_by,
       to_char(changed_at AT TIME ZONE 'America/Los_Angeles',
         'YYYY-MM-DD HH24:MI') AS changed_at
     FROM public.enrollment_changes
     WHERE enrollment_id = $1 AND new_values IS NOT NULL
     ORDER BY change_id DESC`,
    [enrollmentId],
  );
  return rows;
}
