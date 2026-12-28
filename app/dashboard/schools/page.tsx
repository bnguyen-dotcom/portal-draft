import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { can, requireUser } from "../../lib/session";
import Allowed, { NoAccess } from "../allowed";
import { formatGrades } from "./format-grades";

export const metadata: Metadata = {
  title: "Schools | Portal",
};

type SchoolRow = {
  school_id: string;
  school_name: string;
  school_level: string | null;
  lowest_grade: string | null;
  highest_grade: string | null;
  city: string | null;
  students: number;
};

async function Schools() {
  const user = await requireUser();
  if (!can(user, "schools")) return <NoAccess />;

  // Each student counts once, at the school of their latest enrollment.
  const params: unknown[] = [];
  const result = await query<SchoolRow>(
    `SELECT sc.*, coalesce(c.students, 0) AS students
     FROM public.schools sc
     LEFT JOIN (
       SELECT school_id, count(*)::int AS students FROM (
         SELECT DISTINCT ON (student_uuid) school_id FROM public.enrollments
         ORDER BY student_uuid, entry_date DESC, enrollment_id
       ) latest GROUP BY school_id
     ) c USING (school_id)
     WHERE ${visibleSchools(user, "sc.school_id", params)}
     ORDER BY sc.school_name, sc.school_id`,
    params,
  ).catch((error: Error) => {
    console.error("Loading schools failed:", error.message);
    return null;
  });
  if (!result) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load schools. Please try again later.
      </p>
    );
  }
  if (result.rows.length === 0) return <p>No schools yet.</p>;

  return (
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            {["School", "Level", "Grades", "City"].map((heading) => (
              <th
                key={heading}
                scope="col"
                className="px-4 py-3 font-semibold whitespace-nowrap"
              >
                {heading}
              </th>
            ))}
            <th scope="col" className="px-4 py-3 text-right font-semibold">
              Students
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {result.rows.map((school) => (
            <tr key={school.school_id}>
              <td className="px-4 py-3">
                <Link
                  href={`/dashboard/schools/${encodeURIComponent(school.school_id)}`}
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  {school.school_name}
                </Link>
              </td>
              <td className="px-4 py-3">{school.school_level ?? "—"}</td>
              <td className="px-4 py-3 whitespace-nowrap">
                {formatGrades(school.lowest_grade, school.highest_grade)}
              </td>
              <td className="px-4 py-3">{school.city ?? "—"}</td>
              <td className="px-4 py-3 text-right tabular-nums">
                {school.students.toLocaleString("en-US")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function SchoolsPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Schools</h1>
          <Allowed permission="edit_schools">
            <Link
              href="/dashboard/add/schools"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Add school
            </Link>
          </Allowed>
        </div>
        <Suspense fallback={<p>Loading schools…</p>}>
          <Schools />
        </Suspense>
      </div>
    </main>
  );
}
