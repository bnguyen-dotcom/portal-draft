import { visibleClasses, visibleStudents } from "../../lib/access";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { can, type User } from "../../lib/session";
import type { Scale, Score, Term } from "../grades/rules";
import type { FileInfo, HandIn, Link } from "./rules";

export type Submission = {
  /** Such as "Dec 30, 3:15 PM". */
  submitted: string;
  is_late: boolean;
  files: FileInfo[];
};

/** SQL for when work came in, in California. `b` is the submission. */
export const submittedText = `to_char(
  b.submitted_at AT TIME ZONE 'America/Los_Angeles', 'Mon FMDD, FMHH12:MI AM')`;
/** Work counts as on time until the end of the day it's due. */
export const isLate = `(
  (b.submitted_at AT TIME ZONE 'America/Los_Angeles')::date > a.due_on)`;
const filesOf = (condition: string) => `coalesce((
  SELECT jsonb_agg(jsonb_build_object('file_id', f.file_id,
    'file_name', f.file_name, 'size', f.size_bytes)
    ORDER BY f.created_at, f.file_name)
  FROM public.assignment_files f
  WHERE f.assignment_id = a.assignment_id AND ${condition}), '[]')`;

/** SQL that's true while a student can still hand work in or take it back. */
export const canHandIn = `EXISTS (
  SELECT 1 FROM public.assignments a
  JOIN public.classes c USING (class_id)
  JOIN public.schools sc USING (school_id)
  JOIN public.grading_periods p ON p.district_id = sc.district_id
    AND p.school_year = c.school_year AND p.term = a.term
  JOIN public.student_classes g ON g.class_id = a.class_id
  WHERE a.assignment_id = $1::bigint AND g.student_uuid = $2::uuid
    AND g.left_on IS NULL AND $3::date <= p.closes_on
    AND c.school_year = (SELECT max(school_year) FROM public.classes)
    -- Once it's graded, the work the grade was for has to stay.
    AND NOT EXISTS (SELECT 1 FROM public.assignment_scores s
      WHERE s.assignment_id = a.assignment_id AND s.student_uuid = $2::uuid
        AND s.status IS DISTINCT FROM 'missing'))`;

export type StudentAssignment = {
  assignment_id: string;
  class_id: string;
  course_name: string;
  teacher: string;
  scale: Scale;
  term: Term;
  title: string;
  points: number;
  due_on: string;
  instructions: string;
  links: Link[];
  hand_in: HandIn;
  files: FileInfo[];
  score: Score;
  is_open: boolean;
  submitted: string | null;
  is_late: boolean | null;
  work: FileInfo[];
  /** Whether this person may open the student's files. */
  can_open: boolean;
};

/**
 * One assignment as a student sees it, or null if it isn't theirs. Check that
 * the person may see the student first.
 */
export async function loadStudentAssignment(
  user: User,
  studentId: string,
  assignmentId: string,
  day: string,
) {
  if (!can(user, "grades") || !/^\d{1,15}$/.test(assignmentId)) return null;
  const params: unknown[] = [assignmentId, studentId, day];
  const isTheirs = isFamily(user.group)
    ? "TRUE"
    : visibleClasses(user, "c", params);
  const { rows } = await query<StudentAssignment>(
    `SELECT a.assignment_id, a.class_id, c.course_name,
       t.first_name || ' ' || t.last_name AS teacher,
       c.grading_scale AS scale, a.term, a.title, a.points::float8 AS points,
       a.due_on, a.instructions, a.links, a.hand_in,
       ${filesOf("f.student_uuid IS NULL")} AS files,
       coalesce(s.status, s.score::float8::text, '') AS score,
       ${canHandIn} AS is_open, ${submittedText} AS submitted,
       ${isLate} AS is_late, ${filesOf("f.student_uuid = $2::uuid")} AS work,
       ${isTheirs} AS can_open
     FROM public.assignments a
     JOIN public.classes c USING (class_id)
     JOIN public.teachers t USING (teacher_id)
     JOIN public.student_classes g
       ON g.class_id = a.class_id AND g.student_uuid = $2::uuid
     LEFT JOIN public.assignment_scores s
       ON s.assignment_id = a.assignment_id AND s.student_uuid = $2::uuid
     LEFT JOIN public.assignment_submissions b
       ON b.assignment_id = a.assignment_id AND b.student_uuid = $2::uuid
     WHERE a.assignment_id = $1::bigint
       AND c.school_year = (SELECT max(school_year) FROM public.classes)
       AND (g.left_on IS NULL OR s.assignment_id IS NOT NULL
         OR b.assignment_id IS NOT NULL)`,
    params,
  );
  return rows[0] ?? null;
}

/** The files a teacher added to an assignment. */
export async function loadMaterials(assignmentId: string) {
  const { rows } = await query<FileInfo>(
    `SELECT file_id, file_name, size_bytes::float8 AS size
     FROM public.assignment_files
     WHERE assignment_id = $1 AND student_uuid IS NULL
     ORDER BY created_at, file_name`,
    [assignmentId],
  );
  return rows;
}

/** What each student handed in, by student. Check access to the class first. */
export async function loadSubmissions(assignmentId: string) {
  const { rows } = await query<Submission & { student_uuid: string }>(
    `SELECT b.student_uuid, ${submittedText} AS submitted, ${isLate} AS is_late,
       ${filesOf("f.student_uuid = b.student_uuid")} AS files
     FROM public.assignment_submissions b
     JOIN public.assignments a USING (assignment_id)
     WHERE b.assignment_id = $1`,
    [assignmentId],
  );
  return new Map(rows.map((row) => [row.student_uuid, row]));
}

export type StoredFile = {
  assignment_id: string;
  student_uuid: string | null;
  file_name: string;
};

/**
 * Finds a file this person may open, or null. Staff need the class it was
 * for. Families get the teacher's files, and only their own student's work.
 */
export async function findFile(user: User, fileId: string) {
  if (!can(user, "grades")) return null;
  const params: unknown[] = [fileId];
  const isAllowed = isFamily(user.group)
    ? `EXISTS (SELECT 1 FROM public.student_classes g
         WHERE g.class_id = a.class_id
           AND (f.student_uuid IS NULL OR f.student_uuid = g.student_uuid)
           AND ${visibleStudents(user, "g.student_uuid", params)})`
    : visibleClasses(user, "c", params);
  const { rows } = await query<StoredFile>(
    `SELECT f.assignment_id, f.student_uuid, f.file_name
     FROM public.assignment_files f
     JOIN public.assignments a USING (assignment_id)
     JOIN public.classes c USING (class_id)
     WHERE f.file_id = $1::uuid AND ${isAllowed}`,
    params,
  );
  return rows[0] ?? null;
}
