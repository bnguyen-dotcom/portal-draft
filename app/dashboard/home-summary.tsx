import Link from "next/link";
import type { ReactNode } from "react";
import { visibleSchools, visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import { can, type User } from "../lib/session";
import BarList from "./bar-list";
import { compareGrades } from "./student-filters";
import { listHref, StudentTable, type StudentRow } from "./student-list";
import { getPhotoUrls } from "../lib/photos";

const cardClass =
  "rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950";
const totalClass = `${cardClass} colorful:border-t-4 colorful:border-t-blue-600`;

async function loadSummary(user: User) {
  const totalParams: unknown[] = [];
  const statusParams: unknown[] = [];
  const gradeParams: unknown[] = [];
  const recentParams: unknown[] = [];
  const [totals, statuses, grades, recent] = await Promise.all([
    query<{ schools: number; guardians: number }>(
      `SELECT (SELECT count(*)::int FROM public.schools
           WHERE ${visibleSchools(user, "school_id", totalParams)}) AS schools,
         (SELECT count(*)::int FROM public.guardians g
           WHERE ${visibleStudents(user, "g.student_uuid", totalParams)}) AS guardians`,
      totalParams,
    ),
    query<{ status: string; count: number }>(
      `SELECT status, count(*)::int AS count FROM public.students s
       WHERE ${visibleStudents(user, "s.id", statusParams)}
       GROUP BY status ORDER BY count DESC, status`,
      statusParams,
    ),
    // Each student counts once, in the grade of their latest enrollment.
    query<{ grade: string; count: number }>(
      `SELECT grade_level AS grade, count(*)::int AS count FROM (
         SELECT DISTINCT ON (student_uuid) grade_level FROM public.enrollments e
         WHERE ${visibleStudents(user, "e.student_uuid", gradeParams)}
         ORDER BY student_uuid, entry_date DESC, enrollment_id
       ) latest GROUP BY grade_level`,
      gradeParams,
    ),
    query<StudentRow>(
      `SELECT s.id, s.student_id, s.first_name, s.last_name, s.preferred_name,
         s.status, e.school_name, e.grade_level
       FROM (
         SELECT * FROM public.students s
         WHERE ${visibleStudents(user, "s.id", recentParams)}
         ORDER BY created_at DESC, id LIMIT 5
       ) s
       LEFT JOIN LATERAL (
         SELECT sc.school_name, en.grade_level
         FROM public.enrollments en JOIN public.schools sc USING (school_id)
         WHERE en.student_uuid = s.id
         ORDER BY en.entry_date DESC, en.enrollment_id LIMIT 1
       ) e ON true
       ORDER BY s.created_at DESC, s.id`,
      recentParams,
    ),
  ]);
  return {
    ...totals.rows[0],
    statuses: statuses.rows,
    grades: grades.rows.sort((a, b) => compareGrades(a.grade, b.grade)),
    recent: recent.rows,
    photoUrls: await getPhotoUrls(recent.rows.map((row) => row.id)),
  };
}

function Total({ label, value }: { label: string; value: number }) {
  return (
    <>
      <span className="block text-sm text-zinc-600 dark:text-zinc-400">
        {label}
      </span>
      <span className="mt-1 block text-3xl font-semibold">
        {value.toLocaleString("en-US")}
      </span>
    </>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className={cardClass}>
      <h2 className="mb-3 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function HomeSummary({ user }: { user: User }) {
  if (!can(user, "students")) return null;
  const summary = await loadSummary(user).catch((error: Error) => {
    console.error("Loading the summary failed:", error.message);
    return null;
  });
  if (!summary) {
    return (
      <p role="alert" className="mt-8 text-red-600 dark:text-red-400">
        Couldn&apos;t load the totals. Please try again later.
      </p>
    );
  }

  const { schools, guardians, statuses, grades, recent, photoUrls } = summary;
  const students = statuses.reduce((sum, row) => sum + row.count, 0);
  const active = statuses.find((row) => row.status === "Active")?.count ?? 0;
  const notEnrolled =
    students - grades.reduce((sum, row) => sum + row.count, 0);
  const linkedCard = `${totalClass} block hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:border-blue-400`;

  return (
    <>
      <div className="mt-8 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Link href="/dashboard/students" className={linkedCard}>
          <Total label="Students" value={students} />
        </Link>
        <Link
          href={listHref({ filters: { status: ["Active"] } })}
          className={linkedCard}
        >
          <Total label="Active students" value={active} />
        </Link>
        {can(user, "schools") && (
          <Link href="/dashboard/schools" className={linkedCard}>
            <Total label="Schools" value={schools} />
          </Link>
        )}
        {can(user, "guardians") && (
          <div className={totalClass}>
            <Total label="Guardians" value={guardians} />
          </div>
        )}
      </div>

      {students > 0 && (
        <>
          <div className="mt-4 grid items-start gap-4 md:grid-cols-2">
            <Card title="Students by grade">
              <BarList
                bars={grades.map(({ grade, count }) => ({
                  label: grade === "K" ? "Kindergarten" : `Grade ${grade}`,
                  count,
                  href: listHref({ filters: { grade: [grade] } }),
                }))}
              />
              {notEnrolled > 0 && (
                <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                  Not counted: {notEnrolled.toLocaleString("en-US")} with no
                  enrollment.
                </p>
              )}
            </Card>
            <Card title="Students by status">
              <BarList
                bars={statuses.map(({ status, count }) => ({
                  label: status,
                  count,
                  href: listHref({ filters: { status: [status] } }),
                }))}
              />
            </Card>
          </div>
          <section className="mt-10">
            <h2 className="mb-4 text-xl font-semibold">
              Recently added students
            </h2>
            <StudentTable user={user} rows={recent} photoUrls={photoUrls} />
          </section>
        </>
      )}
    </>
  );
}
