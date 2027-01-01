import { visibleClasses, visibleSchools } from "../../../lib/access";
import { query } from "../../../lib/db";
import { isFamily } from "../../../lib/permissions";
import { today } from "../../../lib/school-calendar";
import { can, type User } from "../../../lib/session";

/** Includes people who can see attendance but not take it. */
export const canSeeMissing = (user: User) =>
  !isFamily(user.group) && can(user, "attendance");

/**
 * An SQL condition: whether a student was in a class on a day. The query needs
 * student_classes as g, the student's enrollment as e, and classes as `c`.
 */
export const wasInClass = (day: string, c = "c") => `(
  (g.left_on IS NULL OR g.left_on > ${day}
    -- Their last day at the school still counts.
    OR (g.left_on = ${day} AND e.exit_date = ${day}))
  -- If the next move after that day was into this class, they weren't in it
  -- yet. A first class isn't a move: they've been in it all along.
  AND (
    SELECT CASE WHEN m.from_class_id IS NULL AND m.to_class_id IS NULL
        THEN m.to_teacher_id = ${c}.teacher_id
        ELSE m.to_class_id = ${c}.class_id END
      AND (m.from_teacher_id IS NOT NULL OR m.from_class_id IS NOT NULL)
    FROM public.class_moves m
    WHERE m.student_uuid = g.student_uuid AND m.school_year = ${c}.school_year
      AND m.moved_on > ${day}
      AND (m.from_class_id = ${c}.class_id OR m.to_class_id = ${c}.class_id
        OR (m.from_class_id IS NULL AND m.to_class_id IS NULL
          AND ${c}.teacher_id IN (m.from_teacher_id, m.to_teacher_id)))
    ORDER BY m.move_number LIMIT 1
  ) IS NOT TRUE)`;

export type ClassDay = {
  day: string;
  school_id: string;
  school_name: string;
  /** Null for students who had no class that day. */
  class_id: string | null;
  teacher: string | null;
  /** Null for an elementary class, which is together all day. */
  period: number | null;
  course_name: string | null;
  room: string | null;
  grades: string[];
  students: number;
  /** How many of them nobody has taken attendance for. */
  missing: number;
};

/**
 * The classes that take attendance, on one day or on the latest school days.
 * There's one record a day for each student, so their first class that day
 * takes it. Anyone else who confirms it counts too: the office for the grade,
 * or another of their teachers.
 */
export async function loadClassDays(
  user: User,
  {
    day,
    latest = 1,
    schoolId,
  }: { day?: string; latest?: number; schoolId?: string },
) {
  const params: unknown[] = [today(), day ?? null, latest, schoolId ?? null];
  const schools = visibleSchools(user, "sc.school_id", params);
  const classes =
    user.scope.type === "classes" ? visibleClasses(user, "c", params) : "TRUE";
  const { rows } = await query<ClassDay>(
    `WITH days AS (
       SELECT district_id, day, school_year,
         row_number() OVER (PARTITION BY district_id, school_year
           ORDER BY day) - 1 AS index,
         row_number() OVER (PARTITION BY district_id ORDER BY day DESC) AS ago
       FROM public.school_days WHERE day <= $1::date
     ), enrolled AS MATERIALIZED (
       SELECT e.student_uuid, e.grade_level, e.exit_date, sc.school_id,
         sc.school_name, sc.bell_schedule, d.day, d.school_year, d.index
       FROM public.schools sc
       JOIN days d ON d.district_id = sc.district_id
         AND CASE WHEN $2::date IS NULL THEN d.ago <= $3::int
           ELSE d.day = $2::date END
       JOIN public.enrollments e ON e.school_id = sc.school_id
         AND e.entry_date <= d.day AND coalesce(e.exit_date, 'infinity') >= d.day
       WHERE ($4::text IS NULL OR sc.school_id = $4) AND ${schools}
     ), placed AS MATERIALIZED (
       -- Gathered once, because looking each one up for every day is slow.
       SELECT g.student_uuid, g.left_on, c.class_id, c.school_id,
         c.school_year, c.teacher_id, c.period
       FROM public.classes c JOIN public.student_classes g USING (class_id)
       WHERE c.school_year = ANY (ARRAY(SELECT DISTINCT school_year FROM enrolled))
     ), held AS MATERIALIZED (
       SELECT e.student_uuid, e.grade_level, e.school_id, e.day,
         g.class_id, g.teacher_id, g.period,
         -- On odd and even days, only half of the periods meet.
         g.period IS NULL OR e.bell_schedule = 'daily'
           OR g.period % 2 <> e.index % 2 AS meets
       FROM enrolled e
       JOIN placed g USING (student_uuid, school_id, school_year)
       WHERE ${wasInClass("e.day", "g")}
     ), first AS (
       SELECT DISTINCT ON (student_uuid, day) student_uuid, day, class_id
       FROM held
       ORDER BY student_uuid, day, meets DESC, period NULLS FIRST, class_id
     ), taken AS (
       SELECT h.student_uuid, h.day FROM held h
       JOIN public.attendance_class_rolls r USING (class_id, day)
       UNION
       SELECT h.student_uuid, h.day FROM held h
       JOIN public.attendance_rolls r USING (school_id, grade_level, day, teacher_id)
       UNION
       SELECT e.student_uuid, e.day FROM enrolled e
       JOIN public.attendance_rolls r USING (school_id, grade_level, day)
       WHERE r.teacher_id IS NULL
     )
     SELECT e.day::text, e.school_id, e.school_name, c.class_id::text,
       t.first_name || ' ' || t.last_name AS teacher, c.period,
       c.course_name, c.room, array_agg(DISTINCT e.grade_level) AS grades,
       count(*)::int AS students,
       (count(*) FILTER (WHERE k.student_uuid IS NULL))::int AS missing
     FROM enrolled e
     LEFT JOIN first f USING (student_uuid, day)
     LEFT JOIN taken k USING (student_uuid, day)
     LEFT JOIN public.classes c USING (class_id)
     LEFT JOIN public.teachers t ON t.teacher_id = c.teacher_id
     WHERE ${classes}
     GROUP BY e.day, e.school_id, e.school_name, c.class_id, t.teacher_id
     ORDER BY e.day DESC, e.school_name, c.period NULLS FIRST,
       t.last_name, t.first_name, c.class_id`,
    params,
  );
  return rows;
}
