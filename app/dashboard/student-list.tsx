import Link from "next/link";
import { visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import { getPhotoUrls } from "../lib/photos";
import type { User } from "../lib/session";
import DataTable, { type DataRow } from "./lists/data-table";
import FilterButton from "./lists/filter-button";
import { readSize, sizeQuery } from "./lists/page-size";
import Pager from "./lists/pager";
import {
  filterConditions,
  type SqlColumn,
  sortExpression,
  toPatterns,
} from "./lists/table-sql";
import { type Column, type TableState, toQuery } from "./lists/table-state";
import UrlSearch from "./lists/url-search";
import UrlTable from "./lists/url-table";
import { loadColumns, studentColumns } from "./student-filters";
import StudentPhoto from "./student-photo";
import { studentPath } from "./students/[id]/student-tabs";

const USUAL_SIZE = 25;

/** How many students to show, from the URL. */
export const readStudentSize = (rows: unknown) => readSize(rows, USUAL_SIZE);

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
  size: number,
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
  const pageCount = Math.max(1, Math.ceil(total / size));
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
    [...params, size, (page - 1) * size],
  );
  const photoUrls = await getPhotoUrls(rows.map((row) => row.id));
  return { rows, photoUrls, total, page, pageCount, size };
}

/** Builds a link to the list, leaving out anything that isn't set. */
export const listHref = (
  state: Partial<TableState>,
  extra?: Record<string, string>,
) => ({
  pathname: "/dashboard/students",
  query: { ...extra, ...toQuery(state) },
});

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

/** One page of a longer list, with ways to get to the others. */
export function StudentResults({
  user,
  data: { rows, photoUrls, ...counts },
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
  const { pageCount, size } = counts;
  const pages = {
    path,
    state,
    ...counts,
    usualSize: USUAL_SIZE,
    nouns: ["student", "students"] satisfies [string, string],
  };
  return (
    <>
      <Pager {...pages} />
      <UrlTable
        columns={shown}
        otherFilters={columns.filter(
          ({ key }) => !shown.some((column) => column.key === key),
        )}
        rows={toRows(user, rows, photoUrls)}
        state={state}
        path={path}
        keep={sizeQuery(size, USUAL_SIZE)}
      />
      {pageCount > 1 && <Pager {...pages} isBelow />}
    </>
  );
}

export default async function StudentList({
  user,
  state,
  page,
  size,
}: {
  user: User;
  state: TableState;
  page: number;
  size: number;
}) {
  const data = await Promise.all([
    loadStudents(user, state, page, size),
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
  const list = {
    path: "/dashboard/students",
    state,
    keep: sizeQuery(size, USUAL_SIZE),
  };
  return (
    <>
      <UrlSearch key={search} {...list} label="Search by name or ID">
        <FilterButton {...list} columns={columns} />
        {search && (
          <Link
            href={listHref({ sort, filters }, list.keep)}
            className="flex h-10 items-center px-2 text-sm font-medium hover:underline"
          >
            Clear search
          </Link>
        )}
      </UrlSearch>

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
