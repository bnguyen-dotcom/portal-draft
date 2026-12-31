import { cache } from "react";
import { visibleSchools, visibleStudents } from "../../lib/access";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { today } from "../../lib/school-calendar";
import { can, type User } from "../../lib/session";
import type { BellRow } from "../schools/bell-rows";
import type { Notice } from "./notice";
import {
  type Bells,
  formatClock,
  type SchoolEvent,
  type SchoolYear,
  type WorkState,
} from "./days";

export type ScheduledClass = Bells & {
  class_id: string;
  school_year: string;
  course_name: string;
  /** Null for elementary classes, which last all day. */
  period: number | null;
  room: string | null;
  /** Who teaches it, for families, or the school, for teachers. */
  detail: string;
  /** The day's times, if they were entered row by row. */
  rows: BellRow[] | null;
  /** The student's grade, or the grades in a teacher's class. */
  grades: string[];
  /** Whose class it is, if there can be more than one child. */
  student: string;
};

/** An assignment. Only a student's own have a page and a state. */
export type Work = {
  day: string;
  label: string;
  href?: string;
  state?: WorkState;
};

export type CalendarData = {
  today: string;
  years: SchoolYear[];
  birthday: string | null;
  /** What the district calls its days off, by date. */
  names: Record<string, string>;
  schoolEvents: SchoolEvent[];
  classes: ScheduledClass[];
  /** Schools with odd and even days, for staff who don't teach. */
  rotating: (Bells & { school_name: string })[];
  work: Work[];
  notice: Notice;
};

export const bells = `sc.bell_schedule, sc.first_class_at::text, sc.class_minutes,
  sc.passing_minutes, sc.lunch_minutes, sc.lunch_after`;
const rowTimes = `CASE WHEN c.period IS NULL THEN sc.day_rows
  WHEN sc.bell_source = 'rows' THEN sc.period_rows END AS rows`;

// The clock and the calendar are on the same page, so these load once for both.
export const loadClasses = cache(async (user: User, studentId?: string) => {
  if (!can(user, "grades")) return [];
  const { scope } = user;
  if (scope.type === "classes") {
    const { rows } = await query<ScheduledClass>(
      `SELECT c.class_id, c.school_year, c.course_name, c.period, c.room,
         sc.school_name AS detail, '' AS student, ${bells}, ${rowTimes},
         ARRAY(
           SELECT DISTINCT e.grade_level FROM public.student_classes g
           JOIN public.enrollments e ON e.student_uuid = g.student_uuid
             AND e.school_id = c.school_id AND e.school_year = c.school_year
           WHERE g.class_id = c.class_id AND g.left_on IS NULL
         ) AS grades
       FROM public.classes c JOIN public.schools sc USING (school_id)
       WHERE c.teacher_id = ANY ($1::uuid[])
         AND c.school_year = (SELECT max(school_year) FROM public.classes)
       ORDER BY c.period, c.class_id`,
      [scope.teacherIds],
    );
    return rows;
  }
  if (scope.type !== "family") return [];
  const params: unknown[] = [studentId ?? null];
  const { rows } = await query<ScheduledClass>(
    `SELECT c.class_id, c.school_year, c.course_name, c.period, c.room,
       t.first_name || ' ' || t.last_name AS detail,
       coalesce(s.preferred_name, s.first_name) AS student, ${bells}, ${rowTimes},
       ARRAY(
         SELECT e.grade_level FROM public.enrollments e
         WHERE e.student_uuid = s.id
         ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1
       ) AS grades
     FROM public.students s
     JOIN public.student_classes g ON g.student_uuid = s.id
     JOIN public.classes c USING (class_id)
     JOIN public.teachers t USING (teacher_id)
     JOIN public.schools sc ON sc.school_id = c.school_id
     WHERE ($1::uuid IS NULL OR s.id = $1) AND g.left_on IS NULL
       AND ${visibleStudents(user, "s.id", params)}
       AND c.school_year = (SELECT max(school_year) FROM public.classes)
     ORDER BY student, s.id, c.period, c.class_id`,
    params,
  );
  return rows;
});

/** This year's assignments: a student's own, or the ones a teacher gave. */
async function loadWork(user: User, studentId?: string): Promise<Work[]> {
  // Someone who sees whole schools would get thousands.
  if (
    !can(user, "grades") ||
    !["classes", "family"].includes(user.scope.type)
  ) {
    return [];
  }
  const params: unknown[] = [];
  type Row = {
    day: string;
    title: string;
    course_name: string;
    /** The child's name, or the periods it's for. */
    who: string | null;
    /** For a student's own work. */
    student_id?: string;
    assignment_id?: string;
    state?: WorkState;
  };
  if (user.scope.type === "classes") {
    params.push(user.scope.teacherIds);
    const { rows } = await query<Row>(
      `SELECT a.due_on::text AS day, a.title, c.course_name,
         'Period ' || string_agg(c.period::text, ', ' ORDER BY c.period) AS who
       FROM public.assignments a JOIN public.classes c USING (class_id)
       WHERE c.teacher_id = ANY ($1::uuid[])
         AND c.school_year = (SELECT max(school_year) FROM public.classes)
       GROUP BY a.due_on, a.title, c.course_name
       ORDER BY a.due_on, min(c.period), c.course_name, a.title`,
      params,
    );
    return rows.map(describeWork);
  }
  params.push(studentId ?? null);
  const { rows } = await query<Row>(
    `WITH work AS (
       SELECT r.status, a.hand_in, a.due_on, a.title, a.assignment_id, c.course_name, c.period,
         s.id AS student_id, coalesce(s.preferred_name, s.first_name) AS name,
         (r.assignment_id IS NOT NULL AND r.status IS DISTINCT FROM 'missing')
           OR EXISTS (SELECT 1 FROM public.assignment_submissions b
             WHERE b.assignment_id = a.assignment_id AND b.student_uuid = s.id)
           AS done
       FROM public.students s
       JOIN public.student_classes g ON g.student_uuid = s.id
       JOIN public.classes c USING (class_id)
       JOIN public.assignments a USING (class_id)
       LEFT JOIN public.assignment_scores r
         ON r.assignment_id = a.assignment_id AND r.student_uuid = s.id
       WHERE ($1::uuid IS NULL OR s.id = $1) AND g.left_on IS NULL
         AND ${visibleStudents(user, "s.id", params)}
         AND c.school_year = (SELECT max(school_year) FROM public.classes)
     )
     SELECT due_on::text AS day, title, course_name, student_id,
       assignment_id,
       CASE WHEN done THEN 'done'
         WHEN status = 'missing' THEN 'late'
         -- Nothing gets handed in for these, so they can't be late.
         WHEN due_on < $${params.push(today())}::date AND hand_in <> 'none'
           THEN 'late'
         ELSE 'todo' END AS state,
       CASE WHEN (SELECT count(DISTINCT student_id) FROM work) > 1
         THEN name END AS who
     FROM work ORDER BY due_on, name, period, assignment_id`,
    params,
  );
  return rows.map(describeWork);

  function describeWork(row: Row): Work {
    const { day, title, course_name, who, state } = row;
    return {
      day,
      label: `${course_name}: ${title}${who ? ` · ${who}` : ""}`,
      ...(state && {
        state,
        href: `/dashboard/students/${row.student_id}/classes/${row.assignment_id}`,
      }),
    };
  }
}

/** An SQL query for the districts whose calendar this person follows. */
function districtsOf(user: User, params: unknown[]) {
  return user.scope.type === "family"
    ? `SELECT s.district_id FROM public.students s
       WHERE ${visibleStudents(user, "s.id", params)}`
    : `SELECT s.district_id FROM public.schools s
       WHERE ${visibleSchools(user, "s.school_id", params)}`;
}

/** SQL for the district this person follows, or null if it isn't just one. */
const oneDistrict = (user: User, params: unknown[]) => `(
  -- Two districts can have different days off, so then it shows neither's.
  SELECT min(district_id) FROM (${districtsOf(user, params)}) d
  HAVING count(DISTINCT district_id) = 1)`;

export const loadNames = cache(async (user: User) => {
  const params: unknown[] = [];
  const { rows } = await query<{ day: string; label: string }>(
    `SELECT day::text, label FROM public.days_off
     WHERE district_id = ${oneDistrict(user, params)}`,
    params,
  );
  return Object.fromEntries(rows.map(({ day, label }) => [day, label]));
});

/** Events at this person's schools, or at their children's. */
async function loadEvents(user: User, studentId?: string) {
  const params: unknown[] = [];
  let schools = `SELECT s.school_id, s.district_id FROM public.schools s
    WHERE ${user.scope.type === "family" ? "FALSE" : visibleSchools(user, "s.school_id", params)}`;
  if (user.scope.type === "family") {
    params.push(studentId ?? null);
    schools = `SELECT DISTINCT ON (e.student_uuid) e.school_id, e.district_id
      FROM public.enrollments e
      WHERE ($1::uuid IS NULL OR e.student_uuid = $1)
        AND ${visibleStudents(user, "e.student_uuid", params)}
      ORDER BY e.student_uuid, e.entry_date DESC, e.enrollment_id`;
  }
  const { rows } = await query<{
    title: string;
    from: string;
    to: string;
    time: string | null;
    school: string | null;
  }>(
    `WITH mine AS (${schools})
     SELECT e.title, e.starts_on::text AS from, e.ends_on::text AS to,
       e.starts_at::text AS time,
       -- Only worth saying if they have more than one school.
       CASE WHEN (SELECT count(DISTINCT school_id) FROM mine) > 1
         THEN sc.school_name END AS school
     FROM public.school_events e
     LEFT JOIN public.schools sc ON sc.school_id = e.school_id
     WHERE e.school_id IN (SELECT school_id FROM mine)
       OR (e.school_id IS NULL
         AND e.district_id IN (SELECT district_id FROM mine))
     ORDER BY e.starts_on, e.starts_at NULLS FIRST, e.event_id`,
    params,
  );
  return rows.map(({ title, time, school, from, to }) => ({
    from,
    to,
    label: [title, time && formatClock(time), school]
      .filter(Boolean)
      .join(" · "),
  }));
}

/** Every school year on record, since people can look back at any month. */
export const loadYears = cache(async (user: User) => {
  const params: unknown[] = [];
  const { rows } = await query<SchoolYear>(
    `SELECT school_year AS name, array_agg(day::text ORDER BY day) AS days
     FROM public.school_days
     WHERE district_id = ${oneDistrict(user, params)}
     GROUP BY school_year`,
    params,
  );
  return rows;
});

async function loadBirthday(user: User) {
  if (user.group !== "student" || user.scope.type !== "family") {
    return user.birthday;
  }
  const { rows } = await query<{ birthday: string }>(
    `SELECT to_char(date_of_birth, 'MM-DD') AS birthday
     FROM public.students WHERE id = $1`,
    [user.scope.studentIds[0] ?? null],
  );
  return rows[0]?.birthday ?? null;
}

async function loadRotating(user: User) {
  if (user.scope.type === "classes" || isFamily(user.group)) return [];
  const params: unknown[] = [];
  const { rows } = await query<CalendarData["rotating"][number]>(
    `SELECT sc.school_name, ${bells} FROM public.schools sc
     WHERE sc.bell_schedule = 'odd_even'
       AND ${visibleSchools(user, "sc.school_id", params)}
     ORDER BY sc.school_name LIMIT 5`,
    params,
  );
  return rows;
}

/** What the calendar shows this person, for one child or all of them. */
export async function loadCalendar(
  user: User,
  studentId?: string,
): Promise<CalendarData> {
  const [years, names, schoolEvents, birthday, classes, rotating, work] =
    await Promise.all([
      loadYears(user),
      loadNames(user),
      loadEvents(user, studentId),
      loadBirthday(user),
      loadClasses(user, studentId),
      loadRotating(user),
      loadWork(user, studentId),
    ]);
  return {
    today: today(),
    years,
    names,
    schoolEvents,
    birthday,
    classes,
    rotating,
    work,
    notice: user.notice,
  };
}
