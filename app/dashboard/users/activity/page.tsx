import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { query } from "../../../lib/db";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { linkClass } from "../../grades/styles";
import {
  filterConditions,
  type SqlColumn,
  sortExpression,
  toPatterns,
} from "../../lists/table-sql";
import {
  type Column,
  readPage,
  readState,
  type TableState,
  toQuery,
} from "../../lists/table-state";
import UrlSearch from "../../lists/url-search";
import UrlTable from "../../lists/url-table";

export const metadata: Metadata = {
  title: "Activity | Portal",
};

const PAGE_SIZE = 50;
const PATH = "/dashboard/users/activity";

const columns: Column[] = [
  { key: "when", label: "When", type: "date", className: "whitespace-nowrap" },
  { key: "who", label: "Who", pick: true },
  { key: "what", label: "What", pick: true, className: "whitespace-nowrap" },
  { key: "student", label: "Student" },
  { key: "details", label: "Details", className: "max-w-xs break-words" },
];

const sqlColumns: Record<string, SqlColumn> = {
  when: {
    sql: "(l.logged_at AT TIME ZONE 'America/Los_Angeles')::date",
    type: "date",
  },
  who: { sql: "l.username", pick: true },
  what: { sql: "l.action", pick: true },
  student: { sql: "s.first_name || ' ' || s.last_name" },
  details: { sql: "l.detail" },
};

async function loadActivity(state: TableState, page: number) {
  const params: unknown[] = [toPatterns(state.search)];
  const conditions = [
    `concat_ws(' ', l.username, l.action, s.first_name, s.last_name, l.detail)
      ILIKE ALL ($1::text[])`,
    ...filterConditions(state, sqlColumns, params),
  ];
  // Newest first within a day too, or oldest first when sorted that way.
  const isOldest = state.sort?.key === "when" && !state.sort.desc;
  const by = sortExpression(state, sqlColumns);
  const [{ rows }, options] = await Promise.all([
    query<Entry>(
      `SELECT l.log_id, l.username, l.action, l.student_uuid, l.detail,
         s.first_name || ' ' || s.last_name AS student,
         to_char(l.logged_at AT TIME ZONE 'America/Los_Angeles',
           'Mon DD, YYYY HH12:MI AM') AS logged_at
       FROM public.access_log l
       LEFT JOIN public.students s ON s.id = l.student_uuid
       WHERE ${conditions.join(" AND ")}
       ORDER BY ${by ? `${by}, ` : ""}l.log_id ${isOldest ? "ASC" : "DESC"}
       LIMIT ${PAGE_SIZE + 1} OFFSET ${(page - 1) * PAGE_SIZE}`,
      params,
    ),
    query<{ key: string; value: string }>(
      `SELECT DISTINCT 'who' AS key, username AS value FROM public.access_log
       UNION SELECT DISTINCT 'what', action FROM public.access_log ORDER BY 2`,
    ),
  ]);
  return { rows, options: options.rows };
}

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

  const urlParams = await searchParams;
  const state = readState(urlParams, columns);
  const page = readPage(urlParams.page);
  const result = await loadActivity(state, page).catch((error: Error) => {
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
  const pageHref = (number: number) => ({
    pathname: PATH,
    query: { ...toQuery(state), page: number },
  });

  return (
    <>
      {intro}
      <UrlSearch
        key={state.search}
        state={state}
        path={PATH}
        label="Search the activity"
      />
      <UrlTable
        path={PATH}
        state={state}
        columns={columns.map((column) => ({
          ...column,
          options: result.options
            .filter(({ key }) => key === column.key)
            .map(({ value }) => ({ value, label: value })),
        }))}
        rows={rows.map((row) => ({
          id: row.log_id,
          values: [
            row.logged_at,
            row.username,
            row.action,
            row.student,
            row.detail || null,
          ],
          cells: [
            row.logged_at,
            row.username,
            row.action,
            row.student && (
              <Link
                key="student"
                href={`/dashboard/students/${row.student_uuid}`}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                {row.student}
              </Link>
            ),
          ],
        }))}
      />
      <p className="mt-4 flex gap-6 text-sm">
        {page > 1 && (
          <Link href={pageHref(page - 1)} className={linkClass}>
            Previous page
          </Link>
        )}
        {result.rows.length > PAGE_SIZE && (
          <Link href={pageHref(page + 1)} className={linkClass}>
            Next page
          </Link>
        )}
      </p>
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
