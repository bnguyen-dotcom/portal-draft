import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { query } from "../../../lib/db";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";

export const metadata: Metadata = {
  title: "Activity | Portal",
};

const PAGE_SIZE = 50;

type Entry = {
  log_id: string;
  logged_at: string;
  username: string;
  action: string;
  student_uuid: string | null;
  student: string | null;
  detail: string | null;
};

const intro = (
  <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
    Who signed in, opened a student&apos;s record or file, or changed something.
    Times are Pacific. Browsing lists isn&apos;t recorded.
  </p>
);

async function Activity({
  searchParams,
}: Pick<PageProps<"/dashboard/users/activity">, "searchParams">) {
  const user = await requireUser();
  if (user.group !== "admin") return <NoAccess />;

  const { before } = await searchParams;
  const start = /^\d{1,15}$/.test(String(before)) ? String(before) : null;
  const result = await query<Entry>(
    `SELECT l.log_id, l.username, l.action, l.student_uuid, l.detail,
       s.first_name || ' ' || s.last_name AS student,
       to_char(l.logged_at AT TIME ZONE 'America/Los_Angeles',
         'Mon DD, YYYY HH12:MI AM') AS logged_at
     FROM public.access_log l
     LEFT JOIN public.students s ON s.id = l.student_uuid
     WHERE $1::bigint IS NULL OR l.log_id < $1
     ORDER BY l.log_id DESC LIMIT ${PAGE_SIZE + 1}`,
    [start],
  ).catch((error: Error) => {
    console.error("Loading activity failed:", error.message);
    return null;
  });
  if (!result) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load the activity. Please try again later.
      </p>
    );
  }
  const rows = result.rows.slice(0, PAGE_SIZE);
  if (rows.length === 0) return <p>Nothing here yet.</p>;

  return (
    <>
      {intro}
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              {["When", "Who", "What", "Student", "Details"].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="px-4 py-3 font-semibold"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {rows.map((row) => (
              <tr key={row.log_id}>
                <td className="px-4 py-3 whitespace-nowrap">{row.logged_at}</td>
                <td className="px-4 py-3">{row.username}</td>
                <td className="px-4 py-3 whitespace-nowrap">{row.action}</td>
                <td className="px-4 py-3">
                  {row.student ? (
                    <Link
                      href={`/dashboard/students/${row.student_uuid}`}
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      {row.student}
                    </Link>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="max-w-xs px-4 py-3 break-words">
                  {row.detail || "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {result.rows.length > PAGE_SIZE && (
        <p className="mt-4 text-sm">
          <Link
            href={{
              pathname: "/dashboard/users/activity",
              query: { before: rows[rows.length - 1].log_id },
            }}
            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Older activity
          </Link>
        </p>
      )}
    </>
  );
}

export default function ActivityPage({
  searchParams,
}: PageProps<"/dashboard/users/activity">) {
  return (
    <>
      <Suspense fallback={<p>Loading activity…</p>}>
        <Activity searchParams={searchParams} />
      </Suspense>
    </>
  );
}
