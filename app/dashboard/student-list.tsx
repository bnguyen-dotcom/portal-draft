import Form from "next/form";
import Link from "next/link";
import { visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import { getPhotoUrls } from "../lib/photos";
import type { User } from "../lib/session";
import {
  filterLabels,
  filterNames,
  filtersFor,
  loadFilterOptions,
  type FilterName,
  type FilterOptions,
  type Filters,
} from "./student-filters";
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

/** Finds the students this person may see that match a search and filters. */
export async function loadStudents(
  user: User,
  search: string,
  filters: Filters,
  requestedPage: number,
) {
  // Every word must appear in a name or ID, so "ana lopez" finds Ana Lopez.
  // The escaping makes % and _ match literally.
  const patterns = search
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);
  const params: unknown[] = [patterns];
  const conditions = [
    `concat_ws(' ', s.first_name, s.middle_name, s.last_name,
      s.preferred_name, s.student_id, s.local_id) ILIKE ALL ($1::text[])`,
    visibleStudents(user, "s.id", params),
  ];

  const filterColumns = {
    school: latestEnrollment("school_id"),
    grade: latestEnrollment("grade_level"),
    status: "s.status",
    gender: "s.gender",
    language: "s.home_language",
  };
  for (const name of filterNames) {
    if (!filters[name]) continue;
    params.push(filters[name]);
    conditions.push(`${filterColumns[name]} = $${params.length}`);
  }
  const where = conditions.join(" AND ");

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
       SELECT * FROM public.students s WHERE ${where}
       ORDER BY s.last_name, s.first_name, s.id
       LIMIT $${params.length + 1} OFFSET $${params.length + 2}
     ) s
     LEFT JOIN LATERAL (
       SELECT sc.school_name, en.grade_level
       FROM public.enrollments en JOIN public.schools sc USING (school_id)
       WHERE en.student_uuid = s.id
       ORDER BY en.entry_date DESC, en.enrollment_id LIMIT 1
     ) e ON true
     ORDER BY s.last_name, s.first_name, s.id`,
    [...params, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );
  const photoUrls = await getPhotoUrls(rows.map((row) => row.id));
  return { rows, photoUrls, total, page, pageCount };
}

/** Builds a link to the list, leaving out anything that isn't set. */
export function listHref(search: string, filters: Filters, page?: number) {
  return {
    pathname: "/dashboard/students",
    query: {
      ...(search && { q: search }),
      ...Object.fromEntries(
        Object.entries(filters).filter(([, value]) => value),
      ),
      ...(page && { page }),
    },
  };
}

function FilterMenu({
  names,
  filters,
  options,
}: {
  names: readonly FilterName[];
  filters: Filters;
  options: FilterOptions;
}) {
  const activeCount = Object.keys(filters).length;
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
      <div className="absolute right-0 z-10 mt-2 flex w-72 flex-col gap-4 rounded-xl border border-zinc-200 bg-white p-4 shadow-lg dark:border-zinc-700 dark:bg-zinc-950">
        {names.map((name) => (
          <label
            key={name}
            className="flex flex-col gap-1.5 text-sm font-medium"
          >
            {filterLabels[name]}
            <select
              name={name}
              defaultValue={filters[name] ?? ""}
              className="h-10 w-full rounded-lg border border-zinc-400 bg-white px-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950"
            >
              <option value="">Any</option>
              {options[name].map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        ))}
        <button
          type="submit"
          className="h-10 cursor-pointer rounded-lg bg-blue-600 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Apply filters
        </button>
      </div>
    </details>
  );
}

function PageLink({
  search,
  filters,
  page,
  disabled,
  children,
}: {
  search: string;
  filters: Filters;
  page: number;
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
      href={listHref(search, filters, page)}
      className={`${className} bg-white hover:bg-zinc-100 dark:bg-zinc-950 dark:hover:bg-zinc-900`}
    >
      {children}
    </Link>
  );
}

/** The rows of a list of students, each linking to the full record. */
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
    <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            {["Name", "Student ID", "School", "Grade", "Status"].map(
              (heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="px-4 py-3 font-semibold whitespace-nowrap"
                >
                  {heading}
                </th>
              ),
            )}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {rows.map((student) => (
            <tr key={student.id}>
              <td className="px-4 py-2">
                <div className="flex items-center gap-3">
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
                      {student.last_name}, {student.first_name}
                    </Link>
                    {student.preferred_name && ` (${student.preferred_name})`}
                  </span>
                </div>
              </td>
              <td className="px-4 py-3">{student.student_id}</td>
              <td className="px-4 py-3">{student.school_name ?? "—"}</td>
              <td className="px-4 py-3">{student.grade_level ?? "—"}</td>
              <td className="px-4 py-3">{student.status}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default async function StudentList({
  user,
  search,
  filters,
  page: requestedPage,
}: {
  user: User;
  search: string;
  filters: Filters;
  page: number;
}) {
  const data = await Promise.all([
    loadStudents(user, search, filters, requestedPage),
    loadFilterOptions(user),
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

  const [{ rows, photoUrls, total, page, pageCount }, options] = data;
  const activeFilters = filterNames.flatMap((name) => {
    const value = filters[name];
    if (!value) return [];
    const label =
      options[name].find((option) => option.value === value)?.label ?? value;
    return [{ name, label }];
  });
  const isNarrowed = search !== "" || activeFilters.length > 0;
  return (
    <>
      {/* The key resets the fields and closes the menu when the list changes. */}
      <Form
        key={JSON.stringify([search, filters])}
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
        <FilterMenu
          names={filtersFor(user)}
          filters={filters}
          options={options}
        />
        {isNarrowed && (
          <Link
            href="/dashboard/students"
            className="flex h-11 items-center px-2 text-sm font-medium hover:underline"
          >
            Clear all
          </Link>
        )}
      </Form>

      {activeFilters.length > 0 && (
        <ul aria-label="Active filters" className="mb-4 flex flex-wrap gap-2">
          {activeFilters.map(({ name, label }) => (
            <li key={name}>
              <Link
                href={listHref(search, { ...filters, [name]: undefined })}
                aria-label={`Remove filter ${filterLabels[name]}: ${label}`}
                className="flex items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-900 hover:bg-blue-200 dark:bg-blue-950 dark:text-blue-100 dark:hover:bg-blue-900"
              >
                {filterLabels[name]}: {label}
                <span aria-hidden="true">×</span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {rows.length === 0 ? (
        <p>
          {isNarrowed
            ? "No students match your search and filters."
            : "No students yet."}
        </p>
      ) : (
        <>
          <StudentTable user={user} rows={rows} photoUrls={photoUrls} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {total.toLocaleString("en-US")}{" "}
              {total === 1 ? "student" : "students"} · Page {page} of{" "}
              {pageCount.toLocaleString("en-US")}
            </p>
            <nav aria-label="Student pages" className="flex gap-2">
              <PageLink
                search={search}
                filters={filters}
                page={page - 1}
                disabled={page <= 1}
              >
                Previous
              </PageLink>
              <PageLink
                search={search}
                filters={filters}
                page={page + 1}
                disabled={page >= pageCount}
              >
                Next
              </PageLink>
            </nav>
          </div>
        </>
      )}
    </>
  );
}
