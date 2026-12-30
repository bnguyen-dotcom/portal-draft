import { query } from "./db";
import { can, type User } from "./session";
import { isUuid } from "./uuid";

/**
 * An SQL condition that's true for the students this person may see. `id` is
 * the column holding the student's id. Adds what it needs to `params`.
 */
export function visibleStudents(user: User, id: string, params: unknown[]) {
  const { scope } = user;
  if (scope.type === "all") return "TRUE";
  if (scope.type === "classes") {
    params.push(scope.teacherIds);
    return `EXISTS (
      SELECT 1 FROM public.student_classes vg
      JOIN public.classes vc USING (class_id)
      WHERE vg.student_uuid = ${id} AND vg.left_on IS NULL
        AND vc.teacher_id = ANY ($${params.length}::uuid[])
        AND vc.school_year = (SELECT max(school_year) FROM public.classes))`;
  }
  if (scope.type === "family") {
    params.push(scope.studentIds, scope.guardianIds);
    return `(${id} = ANY ($${params.length - 1}::uuid[]) OR EXISTS (
      SELECT 1 FROM public.guardians vp
      WHERE vp.student_uuid = ${id} AND vp.can_view_records
        AND vp.guardian_id = ANY ($${params.length}::text[])))`;
  }
  // The student's latest school decides. Someone who has just added a student
  // can also see them until they're enrolled somewhere.
  params.push(scope.schoolIds, user.username);
  return `CASE WHEN EXISTS (
      SELECT 1 FROM public.enrollments ve WHERE ve.student_uuid = ${id}
    ) THEN (
      SELECT ve.school_id FROM public.enrollments ve
      WHERE ve.student_uuid = ${id}
      ORDER BY ve.entry_date DESC, ve.enrollment_id LIMIT 1
    ) = ANY ($${params.length - 1}::text[])
    ELSE EXISTS (
      SELECT 1 FROM public.students vs
      WHERE vs.id = ${id} AND vs.updated_by = $${params.length}
        AND cardinality($${params.length - 1}::text[]) > 0
    ) END`;
}

/** Like visibleStudents, for a column holding a school's id. */
export function visibleSchools(user: User, id: string, params: unknown[]) {
  const { scope } = user;
  if (scope.type === "all") return "TRUE";
  if (scope.type === "schools") {
    params.push(scope.schoolIds);
    return `${id} = ANY ($${params.length}::text[])`;
  }
  if (scope.type === "family") return "FALSE";
  params.push(scope.teacherIds);
  return `${id} IN (SELECT school_id FROM public.teachers
    WHERE teacher_id = ANY ($${params.length}::uuid[]))`;
}

/**
 * An SQL condition that's true for the classes this person may open. `table`
 * is the name the query gives public.classes. Teachers get this year's only.
 */
export function visibleClasses(user: User, table: string, params: unknown[]) {
  const { scope } = user;
  if (scope.type === "all") return "TRUE";
  if (scope.type === "family") return "FALSE";
  if (scope.type === "schools") {
    params.push(scope.schoolIds);
    return `${table}.school_id = ANY ($${params.length}::text[])`;
  }
  params.push(scope.teacherIds);
  return `(${table}.teacher_id = ANY ($${params.length}::uuid[])
    AND ${table}.school_year = (SELECT max(school_year) FROM public.classes))`;
}

/** Schedules show whole schools, so teachers and families don't get them. */
export const canSeeSchedules = (user: User) =>
  can(user, "grades") && ["all", "schools"].includes(user.scope.type);

export async function canSeeStudent(user: User, studentId: string) {
  if (!can(user, "students") || !isUuid(studentId)) return false;
  const params: unknown[] = [studentId];
  const { rows } = await query(
    `SELECT 1 FROM public.students s
     WHERE s.id = $1 AND ${visibleStudents(user, "s.id", params)}`,
    params,
  );
  return rows.length > 0;
}

/** Records who did what. A failure is reported but doesn't stop the work. */
export async function logAccess(
  user: Pick<User, "id" | "username">,
  action: string,
  { studentId, detail }: { studentId?: string; detail?: string } = {},
) {
  await query(
    `INSERT INTO public.access_log
       (user_id, username, action, student_uuid, detail)
     VALUES ($1, $2, $3, $4, $5)`,
    [user.id, user.username, action, studentId ?? null, detail ?? null],
  ).catch((error: { code?: string }) =>
    console.error("Writing the access log failed:", error.code ?? "no code"),
  );
}
