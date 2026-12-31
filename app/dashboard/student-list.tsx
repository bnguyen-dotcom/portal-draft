import Form from "next/form";
import Link from "next/link";
import { visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import { getPhotoUrls } from "../lib/photos";
import type { User } from "../lib/session";
import DataTable, { type DataRow } from "./lists/data-table";
import {
  filterConditions,
  type SqlColumn,
  sortExpression,
  toPatterns,
} from "./lists/table-sql";
import {
  type Column,
  isPicked,
  type TableState,
  toQuery,
} from "./lists/table-state";
import UrlTable from "./lists/url-table";
import { loadColumns, studentColumns } from "./student-filters";
import StudentPhoto from "./student-photo";
import { studentPath } from "./students/[id]/student-tabs";

const PAGE_SIZE = 25;

export type StudentRow = {
  id: string;
  student_id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  status: string;
  school_name: string | null;
  grade_level: string | null;
};

/** One column of the student's most recent enrollment. */
const latestEnrollment = (column: "school_id" | "grade_level") =>
  `(SELECT en.${column} FROM public.enrollments en
    WHERE en.student_uuid = s.id
    ORDER BY en.entry_date DESC, en.enrollment_id LIMIT 1)`;

const sqlColumns: Record<string, SqlColumn> = {
  name: {
    sql: "concat_ws(' ', s.last_name || ',', s.first_name, s.preferred_name)",
    type: "text",
  },
  id: { sql: "s.student_id" },
  school: { sql: latestEnrollment("school_id"), pick: true },
  grade: { sql: latestEnrollment("grade_level"), type: "grade" },
  status: { sql: "s.status", pick: true },
  gender: { sql: "s.gender", pick: true },
  language: { sql: "s.home_language", pick: true },
};

/** Schools are filtered by id, but sorted by the name people see. */
const sortColumns: Record<string, SqlColumn> = {
  ...sqlColumns,
  school: {
    sql: `(SELECT sc.school_name FROM public.schools sc
      WHERE sc.school_id = ${latestEnrollment("school_id")})`,
  },
};

/** Finds the students this person may see that match a search and filters. */
export async function loadStudents(
  user: User,
  state: TableState,
  requestedPage: number,
) {
  // Every word must appear in a name or ID, so "ana lopez" finds Ana Lopez.
  const params: unknown[] = [toPatterns(state.search)];
  const conditions = [
    `concat_ws(' ', s.first_name, s.middle_name, s.last_name,
      s.preferred_name, s.student_id, s.local_id) ILIKE ALL ($1::text[])`,
    visibleStudents(user, "s.id", params),
    ...filterConditions(state, sqlColumns, params),
  ];
  const where = conditions.join(" AND ");
  const by = sortExpression(state, sortColumns);
  const order = `${by ? `${by}, ` : ""}s.last_name, s.first_name, s.id`;

  const count = await query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.students s WHERE ${where}`,
    params,
  );
  const { total } = count.rows[0];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);

  const { rows } = await query<StudentRow>(
    `SELECT s.id, s.student_id, s.first_name, s.last_name, s.preferred_name,
       s.status, e.school_name, e.grade_level
     FROM (
       SELECT s.*, row_number() OVER (ORDER BY ${order}) AS place
       FROM public.students s WHERE ${where}
       ORDER BY place
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
     ) s
     LEFT JOIN LATERAL (
       SELECT sc.school_name, en.grade_level
       FROM public.enrollments en JOIN public.schools sc USING (school_id)
       WHERE en.student_uuid = s.id
       ORDER BY en.entry_date DESC, en.enrollment_id LIMIT 1
     ) e ON true
     ORDER BY s.place`,
    [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );
  const photoUrls = await getPhotoUrls(rows.map((row) => row.id));
  return { rows, photoUrls, total, page, pageCount };
}

/** Builds a link to the list, leaving out anything that isn't set. */
export const listHref = (
  state: Partial<TableState>,
  page?: number,
  pathname = "/dashboard/students",
) => ({ pathname, query: { ...toQuery(state), ...(page && { page }) } });

/** Every filter in one place, including those without a column. */
function FilterMenu({
  columns,
  filters,
}: {
  columns: Column[];
  filters: TableState["filters"];
}) {
  const activeCount = columns.filter(({ key }) => filters[key]).length;
  return (
    <details className="relative">
      <summary
        aria-label={`Filters, ${activeCount} active`}
        title="Filters"
        className="flex h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-zinc-400 bg-white px-3 hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-600 dark:bg-zinc-950 dark:hover:bg-zinc-900 [&::-webkit-details-marker]:hidden"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-5"
        >
          <path d="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" />
        </svg>
        {activeCount > 0 && (
          <span className="flex size-5 items-center justify-center rounded-full bg-blue-600 text-xs font-medium text-white">
            {activeCount}
          </span>
        )}
      </summary>
      <div className="absolute right-0 z-10 mt-2 w-72 rounded-xl border border-zinc-200 bg-white p-4 text-sm shadow-lg dark:border-zinc-700 dark:bg-zinc-950">
        <div className="mb-4 flex max-h-96 flex-col gap-4 overflow-y-auto">
          {columns.map(({ key, label, options = [] }) => (
            <fieldset key={key} className="min-w-0">
              <legend className="mb-1 font-medium">{label}</legend>
              {options.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-900"
                >
                  <input
                    type="checkbox"
                    name={key}
                    value={option.value}
                    defaultChecked={filters[key]?.includes(option.value)}
                  />
                  <span className="min-w-0 break-words">{option.label}</span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
        <button
          type="submit"
          className="h-10 w-full cursor-pointer rounded-lg bg-blue-600 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Apply filters
        </button>
      </div>
    </details>
  );
}

function PageLink({
  href,
  disabled,
  children,
}: {
  href: ReturnType<typeof listHref>;
  disabled: boolean;
  children: string;
}) {
  const className =
    "rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium dark:border-zinc-700";
  if (disabled) {
    return <span className={`${className} opacity-40`}>{children}</span>;
  }
  return (
    <Link
      href={href}
      className={`${className} bg-white hover:bg-zinc-100 dark:bg-zinc-950 dark:hover:bg-zinc-900`}
    >
      {children}
    </Link>
  );
}

const toRows = (
  user: User,
  rows: StudentRow[],
  photoUrls: Map<string, string>,
) =>
  rows.map((student): DataRow => {
    const name = `${student.last_name}, ${student.first_name}`;
    return {
      id: student.id,
      values: [
        [name, student.preferred_name].filter(Boolean).join(" "),
        student.student_id,
        student.school_name,
        student.grade_level,
        student.status,
      ],
      cells: [
        <div key="name" className="flex items-center gap-3">
          <StudentPhoto
            url={photoUrls.get(student.id)}
            firstName={student.first_name}
            lastName={student.last_name}
            size="small"
          />
          <span>
            <Link
              href={studentPath(user, student.id)}
              className="font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              {name}
            </Link>
            {student.preferred_name && ` (${student.preferred_name})`}
          </span>
        </div>,
      ],
    };
  });

/** A short list of students, each linking to the full record. */
export function StudentTable({
  user,
  rows,
  photoUrls,
}: {
  user: User;
  rows: StudentRow[];
  photoUrls: Map<string, string>;
}) {
  return (
    <DataTable columns={studentColumns} rows={toRows(user, rows, photoUrls)} />
  );
}

/** One page of a longer list, with links to the others. */
export function StudentResults({
  user,
  data: { rows, photoUrls, total, page, pageCount },
  columns,
  state,
  path,
}: {
  user: User;
  data: Awaited<ReturnType<typeof loadStudents>>;
  /** From loadColumns. A school's own page leaves its school out of these. */
  columns: Column[];
  state: TableState;
  path: string;
}) {
  const shown = studentColumns.map(
    (column) =>
      columns.find(({ key }) => key === column.key) ?? {
        ...column,
        plain: true,
      },
  );
  return (
    <>
      <UrlTable
        columns={shown}
        otherFilters={columns.filter(
          ({ key }) => !shown.some((column) => column.key === key),
        )}
        rows={toRows(user, rows, photoUrls)}
        state={state}
        path={path}
      />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          {total.toLocaleString("en-US")} {total === 1 ? "student" : "students"}{" "}
          · Page {page} of {pageCount.toLocaleString("en-US")}
        </p>
        <nav aria-label="Student pages" className="flex gap-2">
          <PageLink href={listHref(state, page - 1, path)} disabled={page <= 1}>
            Previous
          </PageLink>
          <PageLink
            href={listHref(state, page + 1, path)}
            disabled={page >= pageCount}
          >
            Next
          </PageLink>
        </nav>
      </div>
    </>
  );
}

export default async function StudentList({
  user,
  state,
  page,
}: {
  user: User;
  state: TableState;
  page: number;
}) {
  const data = await Promise.all([
    loadStudents(user, state, page),
    loadColumns(user),
  ]).catch((error: Error) => {
    console.error("Loading students failed:", error.message);
    return null;
  });

  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load student records. Please try again later.
      </p>
    );
  }

  const [students, columns] = data;
  const { search, sort, filters } = state;
  const isNarrowed = search !== "" || Object.keys(filters).length > 0;
  // The form only has the ticked filters, so it has to carry the others.
  const others = toQuery({
    sort,
    filters: Object.fromEntries(
      columns
        .filter((column) => !isPicked(column) && filters[column.key])
        .map(({ key }) => [key, filters[key]]),
    ),
  });
  return (
    <>
      {/* The key resets the fields and closes the menu when the list changes. */}
      <Form
        key={JSON.stringify(state)}
        action="/dashboard/students"
        className="mb-4 flex flex-wrap gap-2"
      >
        <input
          type="search"
          name="q"
          defaultValue={search}
          maxLength={100}
          aria-label="Search students by name or ID"
          placeholder="Search by name or ID"
          className="h-11 min-w-0 flex-1 rounded-lg border border-zinc-400 bg-white px-3 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950"
        />
        <button
          type="submit"
          className="h-11 cursor-pointer rounded-lg bg-blue-600 px-5 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Search
        </button>
        <FilterMenu columns={columns.filter(isPicked)} filters={filters} />
        {Object.entries(others).map(([name, value]) => (
          <input
            key={name}
            type="hidden"
            name={name}
            value={[value].flat()[0]}
          />
        ))}
        {search && (
          <Link
            href={listHref({ sort, filters })}
            className="flex h-11 items-center px-2 text-sm font-medium hover:underline"
          >
            Clear search
          </Link>
        )}
      </Form>

      {students.total === 0 && !isNarrowed ? (
        <p>No students yet.</p>
      ) : (
        <StudentResults
          user={user}
          data={students}
          columns={columns}
          state={state}
          path="/dashboard/students"
        />
      )}
    </>
  );
}
