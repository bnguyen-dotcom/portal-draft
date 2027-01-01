import { visibleStudents } from "../../../lib/access";
import { query } from "../../../lib/db";
import { isFamily } from "../../../lib/permissions";
import { can, type User } from "../../../lib/session";
import type { Part, Reason, Status } from "./rules";

/** Admins have every permission, but only families have children to report. */
export const canReport = (user: User) =>
  isFamily(user.group) && can(user, "report_absences");

/** The office decides, not teachers, who shouldn't see a doctor's note. */
export const canReview = (user: User) =>
  can(user, "take_attendance") && ["all", "schools"].includes(user.scope.type);

type File = { file_id: string; file_name: string };

export type Report = {
  report_id: string;
  first_day: string;
  last_day: string;
  part: Part;
  leaves_at: string | null;
  arrives_at: string | null;
  reason: Reason;
  note: string | null;
  status: Status;
  reply: string | null;
  reported_at: string;
  files: File[];
};

const columns = `r.report_id, r.first_day::text, r.last_day::text, r.part,
  to_char(r.leaves_at, 'HH24:MI') AS leaves_at,
  to_char(r.arrives_at, 'HH24:MI') AS arrives_at,
  r.reason, r.note, r.status, r.reply,
  to_char(r.reported_at AT TIME ZONE 'America/Los_Angeles',
    'YYYY-MM-DD HH24:MI') AS reported_at,
  coalesce((SELECT jsonb_agg(jsonb_build_object(
      'file_id', f.file_id, 'file_name', f.file_name) ORDER BY f.file_name)
    FROM public.absence_files f WHERE f.report_id = r.report_id), '[]') AS files`;

/**
 * What a student's family has reported, newest first. Notes and files are only
 * for the person who sent them. Check access before calling it.
 */
export async function loadFamilyReports(user: User, studentId: string) {
  const { rows } = await query<Report & { is_own: boolean }>(
    `SELECT ${columns}, r.reported_by = $2 AS is_own
     FROM public.absence_reports r WHERE r.student_uuid = $1
     ORDER BY r.first_day DESC, r.reported_at DESC LIMIT 100`,
    [studentId, user.id],
  );
  return rows.map((row) =>
    row.is_own ? row : { ...row, note: null, files: [] },
  );
}

export type OfficeReport = Report & {
  student_uuid: string;
  student: string;
  student_id: string;
  school: string | null;
  grade: string | null;
  reporter: string;
  decided_by: string | null;
  decided_at: string | null;
  /** The school days it covers, with any absence saved already. */
  days: { day: string; kind: string | null }[];
};

/** The reports waiting for someone's schools, or the latest checked ones. */
export async function loadOfficeReports(user: User, isWaiting: boolean) {
  const params: unknown[] = [];
  const { rows } = await query<OfficeReport>(
    `SELECT ${columns}, r.student_uuid, s.student_id,
       s.last_name || ', ' || s.first_name AS student,
       e.school_name AS school, e.grade_level AS grade,
       coalesce((
         SELECT g.first_name || ' ' || g.last_name
           || coalesce(' (' || lower(g.relationship) || ')', '')
         FROM public.guardians g
         WHERE g.student_uuid = r.student_uuid
           AND g.guardian_id = ANY (u.guardian_ids)
         ORDER BY g.guardian_id LIMIT 1), u.username) AS reporter,
       r.decided_by,
       to_char(r.decided_at AT TIME ZONE 'America/Los_Angeles',
         'YYYY-MM-DD HH24:MI') AS decided_at,
       coalesce((
         SELECT jsonb_agg(jsonb_build_object('day', d.day, 'kind', a.kind)
           ORDER BY d.day)
         FROM public.school_days d
         LEFT JOIN public.absences a
           ON a.student_uuid = r.student_uuid AND a.day = d.day
         WHERE d.district_id = s.district_id
           AND d.day BETWEEN r.first_day AND r.last_day), '[]') AS days
     FROM public.absence_reports r
     JOIN public.students s ON s.id = r.student_uuid
     JOIN public.portal_users u ON u.user_id = r.reported_by
     LEFT JOIN LATERAL (
       SELECT sc.school_name, en.grade_level
       FROM public.enrollments en JOIN public.schools sc USING (school_id)
       WHERE en.student_uuid = s.id AND en.entry_date <= r.first_day
       ORDER BY en.entry_date DESC, en.enrollment_id LIMIT 1
     ) e ON true
     WHERE r.status ${isWaiting ? "= 'new'" : "<> 'new'"}
       AND ${visibleStudents(user, "s.id", params)}
     ORDER BY ${isWaiting ? "r.first_day, r.reported_at" : "coalesce(r.decided_at, r.reported_at) DESC"}
     LIMIT 500`,
    params,
  );
  return rows;
}

/** How many reports are waiting for this person. */
export async function countWaiting(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<{ count: number }>(
    `SELECT count(*)::int AS count FROM public.absence_reports r
     WHERE r.status = 'new'
       AND ${visibleStudents(user, "r.student_uuid", params)}`,
    params,
  );
  return rows[0].count;
}

/** A file this person may open: their own, or one the office has to check. */
export async function findAbsenceFile(user: User, fileId: string) {
  const params: unknown[] = [fileId, user.id];
  const own = canReport(user) ? "f.uploaded_by = $2" : "$2::text IS NULL";
  const office = canReview(user) ? "TRUE" : "FALSE";
  const { rows } = await query<{
    file_name: string;
    uploaded_by: string;
    student_uuid: string;
  }>(
    `SELECT f.file_name, f.uploaded_by, r.student_uuid
     FROM public.absence_files f JOIN public.absence_reports r USING (report_id)
     WHERE f.file_id = $1 AND (${own} OR ${office})
       AND ${visibleStudents(user, "r.student_uuid", params)}`,
    params,
  );
  return rows[0];
}
