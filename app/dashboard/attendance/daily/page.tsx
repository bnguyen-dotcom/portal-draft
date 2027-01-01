import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { visibleClasses } from "../../../lib/access";
import { hasPeriods } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { today as getToday } from "../../../lib/school-calendar";
import { can, requireUser, type User } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { formatDay } from "../../calendar/days";
import { isDay } from "../../lists/table-state";
import { wasInClass } from "../missing/data";
import { loadScope } from "../scope";
import RollForm, { type RollStudent } from "./roll-form";

export const metadata: Metadata = {
  title: "Take attendance | Portal",
};

const fieldClass =
  "h-10 max-w-full rounded-lg border border-zinc-400 bg-white px-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950";
const grades = ["K", ...Array.from({ length: 12 }, (_, i) => String(i + 1))];

// The day is $3.
const studentColumns = `s.id, s.last_name || ', ' || s.first_name AS name,
  s.student_id, a.kind, a.reason, a.periods, (
    SELECT jsonb_build_object('part', r.part, 'reason', r.reason,
      'status', r.status, 'leaves', to_char(r.leaves_at, 'HH24:MI'),
      'arrives', to_char(r.arrives_at, 'HH24:MI'))
    FROM public.absence_reports r
    WHERE r.student_uuid = s.id AND r.status <> 'cancelled'
      AND $3::date BETWEEN r.first_day AND r.last_day
    ORDER BY r.reported_at DESC LIMIT 1) AS report`;
const savedColumns = `r.saved_by, to_char(
  r.saved_at AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD HH24:MI') AS saved_at`;

/** Teachers get only their own students; `teacherId` is null for others. */
async function loadRoll(
  school: string,
  grade: string,
  day: string,
  teacherId: string | null,
) {
  const params = [school, grade, day, teacherId];
  const [students, saved] = await Promise.all([
    query<RollStudent>(
      `SELECT ${studentColumns}
       FROM public.enrollments e
       JOIN public.students s ON s.id = e.student_uuid
       LEFT JOIN public.absences a ON a.student_uuid = s.id AND a.day = $3
       WHERE e.school_id = $1 AND e.grade_level = $2 AND e.entry_date <= $3
         AND coalesce(e.exit_date, 'infinity') >= $3
         AND ($4::uuid IS NULL OR EXISTS (
           SELECT 1 FROM public.student_classes g
           JOIN public.classes c USING (class_id)
           WHERE g.student_uuid = s.id AND g.left_on IS NULL
             AND c.teacher_id = $4
             AND c.school_id = $1 AND c.school_year = e.school_year))
       ORDER BY s.last_name, s.first_name, s.id`,
      params,
    ),
    query<{ saved_by: string; saved_at: string }>(
      `SELECT ${savedColumns}
       FROM public.attendance_rolls r
       WHERE school_id = $1 AND grade_level = $2 AND day = $3
         AND teacher_id IS NOT DISTINCT FROM $4::uuid`,
      params,
    ),
  ]);
  return { students: students.rows, saved: saved.rows[0] };
}

/** One class on one day, if this person may take its attendance. */
async function loadClassRoll(user: User, classId: string, day: string) {
  const params: unknown[] = [classId, day];
  const { rows } = await query<{
    school_id: string;
    school_name: string;
    course_name: string;
    period: number | null;
    teacher: string;
    is_school_day: boolean;
    saved_by: string | null;
    saved_at: string | null;
  }>(
    `SELECT c.school_id, sc.school_name, c.course_name, c.period,
       t.first_name || ' ' || t.last_name AS teacher, EXISTS (
         SELECT 1 FROM public.school_days d
         WHERE d.district_id = sc.district_id AND d.day = $2
           AND d.school_year = c.school_year) AS is_school_day,
       ${savedColumns}
     FROM public.classes c
     JOIN public.schools sc ON sc.school_id = c.school_id
     JOIN public.teachers t ON t.teacher_id = c.teacher_id
     LEFT JOIN public.attendance_class_rolls r
       ON r.class_id = c.class_id AND r.day = $2
     WHERE c.class_id = $1 AND ${visibleClasses(user, "c", params)}`,
    params,
  );
  const [item] = rows;
  if (!item) return null;
  const { rows: students } = await query<RollStudent>(
    `SELECT ${studentColumns}
     FROM public.classes c
     JOIN public.student_classes g USING (class_id)
     JOIN public.students s ON s.id = g.student_uuid
     JOIN public.enrollments e ON e.student_uuid = s.id
       AND e.school_id = c.school_id
       AND e.entry_date <= $3::date
       AND coalesce(e.exit_date, 'infinity') >= $3::date
     LEFT JOIN public.absences a ON a.student_uuid = s.id AND a.day = $3::date
     WHERE c.class_id = $1 AND c.school_id = $2
       AND ${wasInClass("$3::date")}
     ORDER BY s.last_name, s.first_name, s.id`,
    [classId, item.school_id, day],
  );
  return { ...item, students };
}

/** The grades of a teacher's students this year. */
async function loadTaughtGrades(teacherId: string) {
  const { rows } = await query<{ grade_level: string }>(
    `SELECT DISTINCT e.grade_level FROM public.classes c
     JOIN public.student_classes g USING (class_id)
     JOIN public.enrollments e ON e.student_uuid = g.student_uuid
       AND e.school_year = c.school_year AND e.school_id = c.school_id
     WHERE c.teacher_id = $1 AND g.left_on IS NULL
       AND c.school_year = (SELECT max(school_year) FROM public.classes)`,
    [teacherId],
  );
  return grades.filter((grade) =>
    rows.some((row) => row.grade_level === grade),
  );
}

/** Opened from the list of missing attendance. */
async function ClassRoll({
  user,
  classId,
  day,
}: {
  user: User;
  classId: string;
  day: string;
}) {
  const roll = await loadClassRoll(user, classId, day).catch((error: Error) => {
    console.error("Loading class attendance failed:", error.message);
    return undefined;
  });
  if (roll === undefined) return loadError;
  if (!roll) return <NoAccess />;
  const name = roll.period === null ? "Homeroom" : roll.course_name;
  return (
    <>
      <p className="mb-6 text-sm">
        <Link
          href={`/dashboard/attendance/missing?day=${day}`}
          className="font-medium text-blue-600 hover:underline dark:text-blue-400"
        >
          Back to missing attendance
        </Link>
      </p>
      <h2 className="text-xl font-semibold">
        {roll.period !== null && `Period ${roll.period}: `}
        {name}, {roll.teacher}
      </h2>
      <p className="mb-4">
        {roll.school_name} ·{" "}
        {formatDay(day, {
          weekday: "long",
          month: "long",
          day: "numeric",
          year: "numeric",
        })}
      </p>
      {day > getToday() ? (
        <p>That day hasn&apos;t happened yet.</p>
      ) : !roll.is_school_day ? (
        <p>That wasn&apos;t a school day for this class.</p>
      ) : roll.students.length === 0 ? (
        <p>Nobody was in this class that day.</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            Everyone is present unless you change it.
            {roll.saved_by &&
              ` Last confirmed by ${roll.saved_by} on ${roll.saved_at}.`}
          </p>
          <RollForm
            key={`${classId} ${day} ${roll.saved_at}`}
            schoolId={roll.school_id}
            grade=""
            classId={classId}
            day={day}
            showPeriods={roll.period !== null}
            students={roll.students}
          />
        </>
      )}
    </>
  );
}

const loadError = (
  <p role="alert" className="text-red-600 dark:text-red-400">
    Couldn&apos;t load attendance. Please try again later.
  </p>
);

async function Daily({
  searchParams,
}: Pick<PageProps<"/dashboard/attendance/daily">, "searchParams">) {
  const user = await requireUser();
  if (!can(user, "take_attendance")) return <NoAccess />;

  const params = await searchParams;
  const failed = (error: Error) => {
    console.error("Loading daily attendance failed:", error.message);
    return undefined;
  };
  // The day decides the school year, so any year in the URL is ignored.
  const requested =
    typeof params.day === "string" && isDay(params.day)
      ? params.day
      : undefined;
  if (typeof params.class === "string" && requested) {
    if (!/^\d{1,15}$/.test(params.class)) return <NoAccess />;
    return <ClassRoll user={user} classId={params.class} day={requested} />;
  }
  const startYear =
    requested &&
    Number(requested.slice(0, 4)) - (requested.slice(5) < "07-01" ? 1 : 0);
  const scope = await loadScope(user, {
    ...params,
    year: startYear ? `${startYear}-${startYear + 1}` : undefined,
  }).catch(failed);
  if (scope === undefined) return loadError;
  if (scope === null) return <p>There&apos;s no school calendar yet.</p>;

  const { school, schools, days, today, district, teacherId } = scope;
  const past = days.filter((day) => day <= today);
  const day = requested ?? past[past.length - 1];
  const choices = teacherId
    ? await loadTaughtGrades(teacherId).catch(() => grades)
    : grades;
  const grade =
    choices.find((item) => item === params.grade) ??
    (choices.length === 1 ? choices[0] : undefined);
  const isSchoolDay = past.includes(day);
  // Teachers can only change attendance for the classes they teach now.
  const isPastYear = !!teacherId && scope.schoolYear !== scope.years[0];
  const roll =
    school && grade && isSchoolDay && !isPastYear
      ? await loadRoll(school.school_id, grade, day, teacherId ?? null).catch(
          failed,
        )
      : null;

  return (
    <>
      <Form
        key={`${school?.school_id} ${grade} ${day}`}
        action="/dashboard/attendance/daily"
        className="mb-6 flex flex-wrap items-end gap-3"
      >
        <input type="hidden" name="district" value={district.district_id} />
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
          School
          <select
            name="school"
            required
            defaultValue={school?.school_id ?? ""}
            className={fieldClass}
          >
            <option value="">Choose a school</option>
            {schools.map((item) => (
              <option key={item.school_id} value={item.school_id}>
                {item.school_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Grade
          <select
            name="grade"
            required
            defaultValue={grade ?? ""}
            className={fieldClass}
          >
            <option value="">Choose</option>
            {choices.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Date
          <input
            type="date"
            name="day"
            required
            defaultValue={day}
            max={today}
            className={fieldClass}
          />
        </label>
        <button
          type="submit"
          className="h-10 cursor-pointer rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Show students
        </button>
      </Form>

      {!school || !grade ? (
        <p>Choose a school, grade and date to see the students.</p>
      ) : !isSchoolDay ? (
        <p>
          {day > today
            ? "That day hasn't happened yet."
            : `${day} wasn't a school day.`}
        </p>
      ) : isPastYear ? (
        <p>You can only take attendance for this school year.</p>
      ) : !roll ? (
        loadError
      ) : roll.students.length === 0 ? (
        <p>
          {teacherId
            ? "None of your students were in that grade on that day."
            : "No students were enrolled in that grade on that day."}
        </p>
      ) : (
        <>
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
            Everyone is present unless you change it.
            {roll.saved &&
              ` Last confirmed by ${roll.saved.saved_by} on ${roll.saved.saved_at}.`}
          </p>
          <RollForm
            key={`${school.school_id} ${grade} ${day} ${roll.saved?.saved_at}`}
            schoolId={school.school_id}
            grade={grade}
            day={day}
            showPeriods={hasPeriods(grade)}
            students={roll.students}
          />
        </>
      )}
    </>
  );
}

export default function DailyAttendancePage({
  searchParams,
}: PageProps<"/dashboard/attendance/daily">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Link
          href="/dashboard/attendance"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← Attendance
        </Link>
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">
          Take attendance
        </h1>
        <Suspense fallback={<p>Loading…</p>}>
          <Daily searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
