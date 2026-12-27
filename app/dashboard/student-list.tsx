import Form from "next/form";
import Link from "next/link";
import { getPool } from "../lib/db";

const PAGE_SIZE = 25;

type StudentRow = {
  id: string;
  student_id: string;
  first_name: string;
  last_name: string;
  preferred_name: string | null;
  status: string;
  school_name: string | null;
  grade_level: string | null;
};

async function loadStudents(search: string, requestedPage: number) {
  // Every word must appear in a name or ID, so "ana lopez" finds Ana Lopez.
  // The escaping makes % and _ match literally.
  const patterns = search
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 5)
    .map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);
  const where = `concat_ws(' ', s.first_name, s.middle_name, s.last_name,
    s.preferred_name, s.student_id, s.local_id) ILIKE ALL ($1::text[])`;

  const pool = getPool();
  const count = await pool.query<{ total: number }>(
    `SELECT count(*)::int AS total FROM public.students s WHERE ${where}`,
    [patterns],
  );
  const { total } = count.rows[0];
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const page = Math.min(requestedPage, pageCount);

  const { rows } = await pool.query<StudentRow>(
    `SELECT s.id, s.student_id, s.first_name, s.last_name, s.preferred_name,
       s.status, e.school_name, e.grade_level
     FROM (
       SELECT * FROM public.students s WHERE ${where}
       ORDER BY s.last_name, s.first_name, s.id LIMIT $2 OFFSET $3
     ) s
     LEFT JOIN LATERAL (
       SELECT sc.school_name, en.grade_level
       FROM public.enrollments en JOIN public.schools sc USING (school_id)
       WHERE en.student_uuid = s.id
       ORDER BY en.entry_date DESC LIMIT 1
     ) e ON true
     ORDER BY s.last_name, s.first_name, s.id`,
    [patterns, PAGE_SIZE, (page - 1) * PAGE_SIZE],
  );
  return { rows, total, page, pageCount };
}

function PageLink({
  search,
  page,
  disabled,
  children,
}: {
  search: string;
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
      href={{
        pathname: "/dashboard",
        query: { ...(search && { q: search }), page },
      }}
      className={`${className} bg-white hover:bg-zinc-100 dark:bg-zinc-950 dark:hover:bg-zinc-900`}
    >
      {children}
    </Link>
  );
}

export default async function StudentList({
  search,
  page: requestedPage,
}: {
  search: string;
  page: number;
}) {
  const data = await loadStudents(search, requestedPage).catch(
    (error: Error) => {
      console.error("Loading students failed:", error.message);
      return null;
    },
  );

  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load student records. Please try again later.
      </p>
    );
  }

  const { rows, total, page, pageCount } = data;
  return (
    <>
      <Form action="/dashboard" className="mb-4 flex flex-wrap gap-2">
        <input
          key={search}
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
        {search && (
          <Link
            href="/dashboard"
            className="flex h-11 items-center px-2 text-sm font-medium hover:underline"
          >
            Clear
          </Link>
        )}
      </Form>

      {rows.length === 0 ? (
        <p>{search ? `No students match "${search}".` : "No students yet."}</p>
      ) : (
        <>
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
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/students/${student.id}`}
                        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                      >
                        {student.last_name}, {student.first_name}
                      </Link>
                      {student.preferred_name && ` (${student.preferred_name})`}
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
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              {total.toLocaleString("en-US")}{" "}
              {total === 1 ? "student" : "students"} · Page {page} of{" "}
              {pageCount.toLocaleString("en-US")}
            </p>
            <nav aria-label="Student pages" className="flex gap-2">
              <PageLink search={search} page={page - 1} disabled={page <= 1}>
                Previous
              </PageLink>
              <PageLink
                search={search}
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
