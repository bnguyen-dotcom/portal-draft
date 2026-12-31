import {
  canSeeStudent,
  visibleClasses,
  visibleStudents,
} from "../../lib/access";
import { query } from "../../lib/db";
import { today } from "../../lib/school-calendar";
import { can, type User } from "../../lib/session";
import type { HandIn, Link } from "../assignments/rules";
import type { GradeTerm, Scale, Score, Term, TermState } from "./rules";

export const isId = (value: string) => /^\d{1,15}$/.test(value);

export type Period = {
  term: Term;
  from_day: string;
  to_day: string;
  closes_on: string;
};

export type SchoolClass = {
  class_id: string;
  school_id: string;
  school_name: string;
  school_year: string;
  course_name: string;
  period: number | null;
  scale: Scale;
  teacher: string;
  is_current: boolean;
  /** Whether this person teaches it and may enter grades. */
  canEnter: boolean;
  periods: Period[];
};

/** Loads a class this person may open, or null. */
export async function loadClass(user: User, id: string) {
  if (!can(user, "grades") || !isId(id)) return null;
  const params: unknown[] = [id];
  const { rows } = await query<Omit<SchoolClass, "canEnter">>(
    `SELECT c.class_id, c.school_id, sc.school_name, c.school_year,
       c.course_name, c.period, c.grading_scale AS scale,
       t.first_name || ' ' || t.last_name AS teacher,
       c.school_year = (SELECT max(school_year) FROM public.classes) AS is_current,
       coalesce((
         SELECT jsonb_agg(jsonb_build_object('term', p.term,
           'from_day', p.from_day, 'to_day', p.to_day, 'closes_on', p.closes_on))
         FROM public.grading_periods p
         WHERE p.district_id = sc.district_id AND p.school_year = c.school_year
       ), '[]') AS periods
     FROM public.classes c
     JOIN public.schools sc USING (school_id)
     JOIN public.teachers t USING (teacher_id)
     WHERE c.class_id = $1 AND ${visibleClasses(user, "c", params)}`,
    params,
  );
  if (rows.length === 0) return null;
  // visibleClasses only lets teachers open their own.
  const canEnter = can(user, "enter_grades") && user.scope.type === "classes";
  return { ...rows[0], canEnter } satisfies SchoolClass;
}

/** The dates that decide when teachers can enter a grade. */
export const periodFor = ({ periods }: SchoolClass, term: GradeTerm) =>
  periods.find((item) => item.term === (term === "fall" ? "fall" : "spring"));

export function termState(item: SchoolClass, term: GradeTerm): TermState {
  if (!item.is_current) return "closed";
  const period = periodFor(item, term);
  if (!period) return "unset";
  const day = today();
  if (day < period.from_day) return "upcoming";
  return day <= period.closes_on ? "open" : "closed";
}

/** Whether this person can add and change the term's assignments. */
export const canPlan = (item: SchoolClass, term: GradeTerm) =>
  item.canEnter && ["open", "upcoming"].includes(termState(item, term));

export type Assignment = {
  assignment_id: string;
  term: Term;
  title: string;
  points: number;
  due_on: string;
};

export type AssignmentDetail = Assignment & {
  instructions: string;
  links: Link[];
  hand_in: HandIn;
};

/**
 * SQL for the fall grade a student brought from the same subject with another
 * teacher. `g` and `c` are their place in the class, and the class.
 */
export const earlierFall = `(
  SELECT eg.fall_grade FROM public.student_classes eg
  JOIN public.classes ec USING (class_id)
  WHERE eg.student_uuid = g.student_uuid AND eg.left_on IS NOT NULL
    AND eg.fall_grade IS NOT NULL AND ec.school_year = c.school_year
    AND ec.course_name = c.course_name AND ec.grading_scale = c.grading_scale
  ORDER BY eg.left_on DESC, ec.class_id DESC LIMIT 1)`;

export type RosterStudent = {
  id: string;
  name: string;
  student_id: string;
  fall: number | null;
  spring: number | null;
  final: number | null;
  /** Their fall grade from a teacher they had before this one. */
  earlier_fall?: number | null;
  /** Scores by assignment id. */
  scores: Record<string, Score>;
};

/** A term's assignments and the students in a class, with their scores. */
export async function loadGradebook(user: User, classId: string, term: Term) {
  const params: unknown[] = [classId, term];
  const [assignments, students] = await Promise.all([
    query<Assignment & { hand_in: HandIn; handed_in: number }>(
      `SELECT a.assignment_id, a.term, a.title, a.points::float8 AS points,
         a.due_on, a.hand_in, (
           SELECT count(*)::int FROM public.assignment_submissions b
           JOIN public.student_classes g ON g.student_uuid = b.student_uuid
             AND g.class_id = a.class_id AND g.left_on IS NULL
           WHERE b.assignment_id = a.assignment_id
         ) AS handed_in
       FROM public.assignments a WHERE a.class_id = $1 AND a.term = $2
       ORDER BY a.due_on DESC, a.assignment_id DESC`,
      [classId, term],
    ),
    query<RosterStudent>(
      `SELECT s.id, s.last_name || ', ' || s.first_name AS name, s.student_id,
         g.fall_grade AS fall, g.spring_grade AS spring, g.final_grade AS final,
         ${earlierFall} AS earlier_fall,
         coalesce((
           SELECT jsonb_object_agg(x.assignment_id,
             coalesce(x.status, x.score::float8::text))
           FROM public.assignment_scores x
           JOIN public.assignments a USING (assignment_id)
           WHERE a.class_id = $1 AND a.term = $2 AND x.student_uuid = s.id
         ), '{}') AS scores
       FROM public.student_classes g
       JOIN public.classes c USING (class_id)
       JOIN public.students s ON s.id = g.student_uuid
       WHERE g.class_id = $1 AND g.left_on IS NULL
         AND ${visibleStudents(user, "s.id", params)}
       ORDER BY s.last_name, s.first_name, s.id`,
      params,
    ),
  ]);
  return { assignments: assignments.rows, students: students.rows };
}

/** Everyone in a class, with their grade and comment for a term. */
export async function loadComments(user: User, classId: string, term: Term) {
  const params: unknown[] = [classId, term];
  const { rows } = await query<{
    id: string;
    name: string;
    grade: number | null;
    value: string;
  }>(
    `SELECT s.id, s.last_name || ', ' || s.first_name AS name,
       CASE $2::text WHEN 'fall' THEN g.fall_grade ELSE g.spring_grade END
         AS grade,
       coalesce(m.comment, '') AS value
     FROM public.student_classes g
     JOIN public.students s ON s.id = g.student_uuid
     LEFT JOIN public.grade_comments m ON m.class_id = g.class_id
       AND m.student_uuid = g.student_uuid AND m.term = $2::text
     WHERE g.class_id = $1 AND g.left_on IS NULL
       AND ${visibleStudents(user, "s.id", params)}
     ORDER BY s.last_name, s.first_name, s.id`,
    params,
  );
  return rows;
}

export type Change = {
  change_id: string;
  changed_at: string;
  /** The same day, to sort by. */
  changed_on: string;
  item: string;
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
  changed_by: string;
};

/** One student's grades in a class, with everything that was changed. */
export async function loadStudentGrades(
  user: User,
  classId: string,
  studentId: string,
) {
  if (!(await canSeeStudent(user, studentId))) return null;
  const [grades, work, changes] = await Promise.all([
    query<
      Omit<RosterStudent, "scores"> & {
        fall_comment: string | null;
        spring_comment: string | null;
      }
    >(
      `SELECT s.id, s.first_name || ' ' || s.last_name AS name, s.student_id,
         g.fall_grade AS fall, g.spring_grade AS spring, g.final_grade AS final,
         (SELECT comment FROM public.grade_comments m
          WHERE m.class_id = $1 AND m.student_uuid = $2 AND m.term = 'fall')
           AS fall_comment,
         (SELECT comment FROM public.grade_comments m
          WHERE m.class_id = $1 AND m.student_uuid = $2 AND m.term = 'spring')
           AS spring_comment
       FROM public.student_classes g
       JOIN public.students s ON s.id = g.student_uuid
       WHERE g.class_id = $1 AND g.student_uuid = $2`,
      [classId, studentId],
    ),
    query<Assignment & { score: Score }>(
      `SELECT a.assignment_id, a.term, a.title, a.points::float8 AS points,
         a.due_on, coalesce(s.status, s.score::float8::text, '') AS score
       FROM public.assignments a
       LEFT JOIN public.assignment_scores s
         ON s.assignment_id = a.assignment_id AND s.student_uuid = $2
       WHERE a.class_id = $1 ORDER BY a.due_on DESC, a.assignment_id DESC`,
      [classId, studentId],
    ),
    query<Change>(
      `SELECT change_id, item, old_value, new_value, reason, changed_by,
         to_char(changed_at AT TIME ZONE 'America/Los_Angeles',
           'Mon DD, YYYY HH12:MI AM') AS changed_at,
         to_char(changed_at AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD')
           AS changed_on
       FROM public.grade_changes WHERE class_id = $1 AND student_uuid = $2
       ORDER BY change_id DESC LIMIT 200`,
      [classId, studentId],
    ),
  ]);
  return grades.rows[0]
    ? { student: grades.rows[0], work: work.rows, changes: changes.rows }
    : null;
}

export type ClassRow = {
  class_id: string;
  course_name: string;
  period: number | null;
  teacher: string;
  school_name: string;
  students: number;
  assignments: number;
};

/** This year's classes, for one school or one teacher's own. */
export async function loadClasses(user: User, schoolId: string | null) {
  const params: unknown[] = [schoolId];
  const { rows } = await query<ClassRow>(
    `SELECT c.class_id, c.course_name, c.period, sc.school_name,
       t.last_name || ', ' || t.first_name AS teacher,
       (SELECT count(*)::int FROM public.student_classes g
         WHERE g.class_id = c.class_id AND g.left_on IS NULL) AS students,
       (SELECT count(*)::int FROM public.assignments a
         WHERE a.class_id = c.class_id) AS assignments
     FROM public.classes c
     JOIN public.schools sc USING (school_id)
     JOIN public.teachers t USING (teacher_id)
     WHERE c.school_year = (SELECT max(school_year) FROM public.classes)
       AND ($1::text IS NULL OR c.school_id = $1)
       AND ${visibleClasses(user, "c", params)}
     ORDER BY sc.school_name, t.last_name, t.first_name, t.teacher_id,
       c.period, c.class_id`,
    params,
  );
  return rows;
}

/** One of a class's assignments. Load the class first to check access. */
export async function loadAssignment(classId: string, assignmentId: string) {
  if (!isId(assignmentId)) return null;
  const { rows } = await query<AssignmentDetail>(
    `SELECT assignment_id, term, title, points::float8 AS points, due_on,
       instructions, links, hand_in
     FROM public.assignments WHERE assignment_id = $1 AND class_id = $2`,
    [assignmentId, classId],
  );
  return rows[0] ?? null;
}
