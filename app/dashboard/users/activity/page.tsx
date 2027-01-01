import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { query } from "../../../lib/db";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import FilterButton from "../../lists/filter-button";
import { sizeQuery } from "../../lists/page-size";
import Pager from "../../lists/pager";
import { readSize } from "../../lists/read-size";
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
} from "../../lists/table-state";
import UrlSearch from "../../lists/url-search";
import UrlTable from "../../lists/url-table";

export const metadata: Metadata = {
  title: "Activity | Portal",
};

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

async function loadActivity(
  state: TableState,
  requestedPage: number,
  size: number,
) {
  const params: unknown[] = [toPatterns(state.search)];
  const conditions = [
    `concat_ws(' ', l.username, l.action, s.first_name, s.last_name, l.detail)
      ILIKE ALL ($1::text[])`,
    ...filterConditions(state, sqlColumns, params),
  ];
  // Newest first within a day too, or oldest first when sorted that way.
  const isOldest = state.sort?.key === "when" && !state.sort.desc;
  const by = sortExpression(state, sqlColumns);
  const from = `FROM public.access_log l
    LEFT JOIN public.students s ON s.id = l.student_uuid
    WHERE ${conditions.join(" AND ")}`;
  const [count, options] = await Promise.all([
    query<{ total: number }>(`SELECT count(*)::int AS total ${from}`, params),
    query<{ key: string; value: string }>(
      `SELECT DISTINCT 'who' AS key, username AS value FROM public.access_log
       UNION SELECT DISTINCT 'what', action FROM public.access_log ORDER BY 2`,
    ),
  ]);
  const { total } = count.rows[0];
  const pageCount = Math.max(1, Math.ceil(total / size));
  // Filters can leave fewer pages than the one in the URL.
  const page = Math.min(requestedPage, pageCount);
  const { rows } = await query<Entry>(
    `SELECT l.log_id, l.username, l.action, l.student_uuid, l.detail,
         s.first_name || ' ' || s.last_name AS student,
         to_char(l.logged_at AT TIME ZONE 'America/Los_Angeles',
           'Mon DD, YYYY HH12:MI AM') AS logged_at
     ${from}
     ORDER BY ${by ? `${by}, ` : ""}l.log_id ${isOldest ? "ASC" : "DESC"}
     LIMIT ${size} OFFSET ${(page - 1) * size}`,
    params,
  );
  return { rows, options: options.rows, total, page, pageCount };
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
  const size = await readSize("activity", urlParams.rows);
  const result = await loadActivity(
    state,
    readPage(urlParams.page),
    size,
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
  const { rows, total, page, pageCount } = result;
  const shown = columns.map((column) => ({
    ...column,
    options: result.options
      .filter(({ key }) => key === column.key)
      .map(({ value }) => ({ value, label: value })),
  }));
  // A new search or filter starts at the first page, with as many rows.
  const list = { path: PATH, state, keep: sizeQuery(size) };
  const pages = {
    list: "activity" as const,
    path: PATH,
    state,
    page,
    pageCount,
    size,
    total,
  };

  return (
    <>
      {intro}
      <UrlSearch key={state.search} {...list} label="Search the activity">
        <FilterButton {...list} columns={shown} />
      </UrlSearch>
      <Pager {...pages} />
      <UrlTable
        {...list}
        columns={shown}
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
      {pageCount > 1 && <Pager {...pages} isBelow />}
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
