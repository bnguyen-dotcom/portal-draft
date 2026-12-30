import { visibleSchools, visibleStudents } from "../../lib/access";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { today } from "../../lib/school-calendar";
import { can, type User } from "../../lib/session";
import type { Bells, SchoolYear } from "./days";

export type ScheduledClass = Bells & {
  class_id: string;
  school_year: string;
  course_name: string;
  /** Null for elementary classes, which last all day. */
  period: number | null;
  room: string | null;
  /** Who teaches it, for families, or the school, for teachers. */
  detail: string;
  /** Whose class it is, if there can be more than one child. */
  student: string;
};

export type CalendarData = {
  today: string;
  years: SchoolYear[];
  birthday: string | null;
  classes: ScheduledClass[];
  /** Schools with odd and even days, for staff who don't teach. */
  rotating: (Bells & { school_name: string })[];
};

const bells = `sc.bell_schedule, sc.first_class_at::text, sc.class_minutes`;

async function loadClasses(user: User, studentId?: string) {
  if (!can(user, "grades")) return [];
  const { scope } = user;
  if (scope.type === "classes") {
    const { rows } = await query<ScheduledClass>(
      `SELECT c.class_id, c.school_year, c.course_name, c.period, c.room,
         sc.school_name AS detail, '' AS student, ${bells}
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
       coalesce(s.preferred_name, s.first_name) AS student, ${bells}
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
}

/** An SQL query for the districts whose calendar this person follows. */
function districtsOf(user: User, params: unknown[]) {
  return user.scope.type === "family"
    ? `SELECT s.district_id FROM public.students s
       WHERE ${visibleStudents(user, "s.id", params)}`
    : `SELECT s.district_id FROM public.schools s
       WHERE ${visibleSchools(user, "s.school_id", params)}`;
}

async function loadYears(user: User) {
  const params: unknown[] = [today()];
  const { rows } = await query<SchoolYear>(
    `SELECT school_year AS name, array_agg(day::text ORDER BY day) AS days
     FROM public.school_days
     WHERE district_id = (
       -- Two districts can have different days off, so then it shows neither's.
       SELECT min(district_id) FROM (${districtsOf(user, params)}) d
       HAVING count(DISTINCT district_id) = 1
     )
     GROUP BY school_year HAVING max(day) >= $1::date - 365`,
    params,
  );
  return rows;
}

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
  const [years, birthday, classes, rotating] = await Promise.all([
    loadYears(user),
    loadBirthday(user),
    loadClasses(user, studentId),
    loadRotating(user),
  ]);
  return { today: today(), years, birthday, classes, rotating };
}
