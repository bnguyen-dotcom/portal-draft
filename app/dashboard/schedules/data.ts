import { visibleClasses, visibleSchools } from "../../lib/access";
import { hasPeriods, PERIODS } from "../../lib/attendance-kinds";
import { query } from "../../lib/db";
import { today } from "../../lib/school-calendar";
import type { User } from "../../lib/session";

export type School = { school_id: string; school_name: string };

/** The middle and high schools this person may see. */
export async function loadSchools(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<School & { highest_grade: string | null }>(
    `SELECT school_id, school_name, highest_grade FROM public.schools s
     WHERE ${visibleSchools(user, "s.school_id", params)}
     ORDER BY school_name`,
    params,
  );
  return rows.filter((school) => hasPeriods(school.highest_grade ?? ""));
}

export type ScheduledClass = {
  class_id: string;
  teacher_id: string;
  course_name: string;
  period: number | null;
  room: string | null;
};
export type Teacher = { teacher_id: string; name: string };
export type ScheduledStudent = {
  id: string;
  name: string;
  student_id: string;
  grade: string;
  class_ids: string[];
};

/**
 * This year's classes at a school, its teachers and the students enrolled
 * there now. Check that the person may see the school first.
 */
export async function loadSchedule(schoolId: string) {
  const [years, teachers, classes, students] = await Promise.all([
    query<{ year: string | null }>(
      "SELECT max(school_year) AS year FROM public.classes",
    ),
    query<Teacher>(
      `SELECT teacher_id, last_name || ', ' || first_name AS name
       FROM public.teachers t
       WHERE school_id = $1 AND (is_active OR EXISTS (
         SELECT 1 FROM public.classes c WHERE c.teacher_id = t.teacher_id
           AND c.school_year = (SELECT max(school_year) FROM public.classes)))
       ORDER BY last_name, first_name, teacher_id`,
      [schoolId],
    ),
    query<ScheduledClass>(
      `SELECT class_id::text, teacher_id, course_name, period, room
       FROM public.classes
       WHERE school_id = $1
         AND school_year = (SELECT max(school_year) FROM public.classes)
       ORDER BY period, course_name, class_id`,
      [schoolId],
    ),
    query<ScheduledStudent>(
      `SELECT s.id, s.last_name || ', ' || s.first_name AS name, s.student_id,
         e.grade_level AS grade,
         ARRAY(
           SELECT c.class_id::text FROM public.student_classes g
           JOIN public.classes c USING (class_id)
           WHERE g.student_uuid = s.id AND c.school_id = $1
             AND c.school_year = e.school_year
         ) AS class_ids
       FROM (
         SELECT DISTINCT ON (student_uuid)
           student_uuid, school_id, school_year, grade_level, exit_date
         FROM public.enrollments
         ORDER BY student_uuid, entry_date DESC, enrollment_id
       ) e
       JOIN public.students s ON s.id = e.student_uuid
       WHERE e.school_id = $1
         AND e.school_year = (SELECT max(school_year) FROM public.classes)
         AND coalesce(e.exit_date, 'infinity') >= $2::date
       ORDER BY s.last_name, s.first_name, s.id`,
      [schoolId, today()],
    ),
  ]);
  return {
    year: years.rows[0].year,
    teachers: teachers.rows,
    classes: classes.rows,
    students: students.rows,
  };
}
export type Schedule = Awaited<ReturnType<typeof loadSchedule>>;

/** The periods to show: the usual six, or more if a school has them. */
export function periodsOf({ classes }: Schedule) {
  const last = Math.max(
    PERIODS.length,
    ...classes.map(({ period }) => period ?? 0),
  );
  return Array.from({ length: last }, (_, index) => index + 1);
}

/** Students who should have a class in a period but don't. */
export function withoutClass(
  { classes, students }: Schedule,
  period: number,
  grade?: string,
) {
  const ids = new Set(
    classes.filter((item) => item.period === period).map((c) => c.class_id),
  );
  return students.filter(
    (student) =>
      hasPeriods(student.grade) &&
      (!grade || student.grade === grade) &&
      !student.class_ids.some((id) => ids.has(id)),
  );
}

/** Finds the school of one of this year's classes, if this person may see it. */
export async function loadClassSchool(user: User, classId: string) {
  if (!/^\d{1,15}$/.test(classId)) return null;
  const params: unknown[] = [classId];
  const { rows } = await query<School>(
    `SELECT sc.school_id, sc.school_name
     FROM public.classes c JOIN public.schools sc USING (school_id)
     WHERE c.class_id = $1
       AND c.school_year = (SELECT max(school_year) FROM public.classes)
       AND ${visibleClasses(user, "c", params)}`,
    params,
  );
  return rows[0] ?? null;
}

export type Choices = { teacher?: string; grade?: string; period?: number };

/** A link to one of these pages, leaving out anything that isn't chosen. */
export function scheduleHref(
  schoolId: string,
  { teacher, grade, period }: Choices = {},
  page: "" | "/no-class" = "",
) {
  const query = new URLSearchParams({ school: schoolId });
  if (teacher) query.set("teacher", teacher);
  if (grade) query.set("grade", grade);
  if (period) query.set("period", String(period));
  return `/dashboard/schedules${page}?${query}`;
}
