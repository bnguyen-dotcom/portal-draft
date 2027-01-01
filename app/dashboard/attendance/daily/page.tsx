import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { hasPeriods } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { can, requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { loadScope } from "../scope";
import RollForm, { type RollStudent } from "./roll-form";

export const metadata: Metadata = {
  title: "Take attendance | Portal",
};

const fieldClass =
  "h-10 max-w-full rounded-lg border border-zinc-400 bg-white px-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950";
const grades = ["K", ...Array.from({ length: 12 }, (_, i) => String(i + 1))];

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
      `SELECT s.id, s.last_name || ', ' || s.first_name AS name, s.student_id,
         a.kind, a.reason, a.periods, (
           SELECT jsonb_build_object('part', r.part, 'reason', r.reason,
             'status', r.status, 'leaves', to_char(r.leaves_at, 'HH24:MI'),
             'arrives', to_char(r.arrives_at, 'HH24:MI'))
           FROM public.absence_reports r
           WHERE r.student_uuid = s.id AND r.status <> 'cancelled'
             AND $3 BETWEEN r.first_day AND r.last_day
           ORDER BY r.reported_at DESC LIMIT 1) AS report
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
      `SELECT saved_by, to_char(saved_at AT TIME ZONE 'America/Los_Angeles',
         'YYYY-MM-DD HH24:MI') AS saved_at
       FROM public.attendance_rolls
       WHERE school_id = $1 AND grade_level = $2 AND day = $3
         AND teacher_id IS NOT DISTINCT FROM $4::uuid`,
      params,
    ),
  ]);
  return { students: students.rows, saved: saved.rows[0] };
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
  const error = (
    <p role="alert" className="text-red-600 dark:text-red-400">
      Couldn&apos;t load attendance. Please try again later.
    </p>
  );
  // The day decides the school year, so any year in the URL is ignored.
  const requested =
    typeof params.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(params.day)
      ? params.day
      : undefined;
  const startYear =
    requested &&
    Number(requested.slice(0, 4)) - (requested.slice(5) < "07-01" ? 1 : 0);
  const scope = await loadScope(user, {
    ...params,
    year: startYear ? `${startYear}-${startYear + 1}` : undefined,
  }).catch(failed);
  if (scope === undefined) return error;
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
        error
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
