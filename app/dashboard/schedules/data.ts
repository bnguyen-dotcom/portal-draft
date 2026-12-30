import { visibleClasses, visibleSchools } from "../../lib/access";
import { hasPeriods, PERIODS } from "../../lib/attendance-kinds";
import { query } from "../../lib/db";
import { today } from "../../lib/school-calendar";
import type { User } from "../../lib/session";
import type { GradedClass } from "../students/[id]/grades";

/** SQL for the school year the app is on. */
export const THIS_YEAR = "(SELECT max(school_year) FROM public.classes)";

/**
 * SQL for the students enrolled at a school now, as a table to select from.
 * Someone's latest enrollment decides. The arguments are SQL too.
 */
export const enrolledNow = (school: string, day: string) => `(
  SELECT * FROM (
    SELECT DISTINCT ON (student_uuid)
      student_uuid, school_id, school_year, grade_level, exit_date
    FROM public.enrollments
    ORDER BY student_uuid, entry_date DESC, enrollment_id
  ) latest
  WHERE school_id = ${school} AND school_year = ${THIS_YEAR}
    AND coalesce(exit_date, 'infinity') >= ${day})`;

export type School = {
  school_id: string;
  school_name: string;
  /** It has grade 6 or above, where each period is a different class. */
  has_periods: boolean;
  /** It has elementary grades, where one teacher has the students all day. */
  has_homerooms: boolean;
};

/** The schools this person may see. */
export async function loadSchools(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<
    Pick<School, "school_id" | "school_name"> &
      Record<"lowest_grade" | "highest_grade", string | null>
  >(
    `SELECT school_id, school_name, lowest_grade, highest_grade
     FROM public.schools s
     WHERE ${visibleSchools(user, "s.school_id", params)}
     ORDER BY school_name`,
    params,
  );
  return rows.map(({ lowest_grade, highest_grade, ...school }) => {
    const has_periods = hasPeriods(highest_grade ?? "");
    return {
      ...school,
      has_periods,
      has_homerooms: !has_periods || !hasPeriods(lowest_grade ?? "6"),
    };
  });
}

export type ScheduledClass = {
  class_id: string;
  teacher_id: string;
  course_name: string;
  period: number | null;
  room: string | null;
  seat_limit: number | null;
  /** High school only. */
  credits: string | null;
};
export type Teacher = { teacher_id: string; name: string; is_active: boolean };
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
      `SELECT ${THIS_YEAR} AS year`,
    ),
    query<Teacher>(
      `SELECT teacher_id, last_name || ', ' || first_name AS name,
         is_active
       FROM public.teachers t
       WHERE school_id = $1 AND (is_active OR EXISTS (
         SELECT 1 FROM public.classes c WHERE c.teacher_id = t.teacher_id
           AND c.school_year = ${THIS_YEAR}))
       ORDER BY last_name, first_name, teacher_id`,
      [schoolId],
    ),
    query<ScheduledClass>(
      `SELECT class_id::text, teacher_id, course_name, period, room,
         seat_limit, credits
       FROM public.classes
       WHERE school_id = $1 AND school_year = ${THIS_YEAR}
       ORDER BY period, course_name, class_id`,
      [schoolId],
    ),
    query<ScheduledStudent>(
      `SELECT s.id, s.last_name || ', ' || s.first_name AS name, s.student_id,
         e.grade_level AS grade,
         ARRAY(
           SELECT c.class_id::text FROM public.student_classes g
           JOIN public.classes c USING (class_id)
           WHERE g.student_uuid = s.id AND g.left_on IS NULL
             AND c.school_id = $1
             AND c.school_year = e.school_year
         ) AS class_ids
       FROM ${enrolledNow("$1", "$2::date")} e
       JOIN public.students s ON s.id = e.student_uuid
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

/** A K-8 school's classes with periods, leaving its elementary teachers out. */
export function withoutHomerooms(schedule: Schedule): Schedule {
  const homerooms = new Set(
    schedule.classes
      .filter(({ period }) => period === null)
      .map(({ teacher_id }) => teacher_id),
  );
  return {
    ...schedule,
    classes: schedule.classes.filter(({ period }) => period !== null),
    teachers: schedule.teachers.filter(
      ({ teacher_id }) => !homerooms.has(teacher_id),
    ),
  };
}

/** The periods to show: the usual six, or more if a school has them. */
export function periodsOf({ classes }: Schedule) {
  const last = Math.max(
    PERIODS.length,
    ...classes.map(({ period }) => period ?? 0),
  );
  return Array.from({ length: last }, (_, index) => index + 1);
}

/** How many students each class has, and how many of them are in a grade. */
export function countByClass({ students }: Schedule, grade?: string) {
  const counts = new Map<string, { all: number; inGrade: number }>();
  for (const student of students) {
    for (const id of student.class_ids) {
      const count = counts.get(id) ?? { all: 0, inGrade: 0 };
      count.all++;
      if (student.grade === grade) count.inGrade++;
      counts.set(id, count);
    }
  }
  return counts;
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
  const { rows } = await query<Pick<School, "school_id" | "school_name">>(
    `SELECT sc.school_id, sc.school_name
     FROM public.classes c JOIN public.schools sc USING (school_id)
     WHERE c.class_id = $1
       AND c.school_year = ${THIS_YEAR}
       AND ${visibleClasses(user, "c", params)}`,
    params,
  );
  return rows[0] ?? null;
}

/** Where a student is enrolled now, or null. Check access first. */
export async function loadStudentSchool(studentId: string) {
  const { rows } = await query<{
    school_id: string;
    school_name: string;
    grade: string;
  }>(
    `SELECT sc.school_id, sc.school_name, e.grade_level AS grade
     FROM (
       SELECT * FROM public.enrollments WHERE student_uuid = $1
       ORDER BY entry_date DESC, enrollment_id LIMIT 1
     ) e JOIN public.schools sc USING (school_id)
     WHERE e.school_year = ${THIS_YEAR}
       AND coalesce(e.exit_date, 'infinity') >= $2::date`,
    [studentId, today()],
  );
  return rows[0] ?? null;
}

/** A student's high school classes, to add up their credits. */
export async function loadCredits(studentId: string) {
  const { rows } = await query<GradedClass>(
    `SELECT c.grading_scale, c.credits, g.final_grade
     FROM public.student_classes g JOIN public.classes c USING (class_id)
     WHERE g.student_uuid = $1 AND c.credits IS NOT NULL`,
    [studentId],
  );
  return rows;
}

export type Choices = {
  view?: "students" | "elementary";
  teacher?: string;
  grade?: string;
  period?: number;
};

/** A link to one of these pages, leaving out anything that isn't chosen. */
export function scheduleHref(
  schoolId: string,
  { view, teacher, grade, period }: Choices = {},
  page: "" | "/no-class" = "",
) {
  const query = new URLSearchParams({ school: schoolId });
  if (view) query.set("view", view);
  if (teacher) query.set("teacher", teacher);
  if (grade) query.set("grade", grade);
  if (period) query.set("period", String(period));
  return `/dashboard/schedules${page}?${query}`;
}

/** One student's schedule, with a period open to change if there's one. */
export const studentScheduleHref = (id: string, period?: number) =>
  `/dashboard/schedules/students/${id}${period ? `?period=${period}` : ""}`;
