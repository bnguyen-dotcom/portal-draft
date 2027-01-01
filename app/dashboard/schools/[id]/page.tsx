import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { canSeeSchedules, visibleSchools } from "../../../lib/access";
import { hasPeriods } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { can, requireUser, type User } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import BarList from "../../bar-list";
import { type Bells, formatClock } from "../../calendar/days";
import { linkClass, mutedClass } from "../../grades/styles";
import { canChangeTimes } from "../../schedules/access";
import FilterButton from "../../lists/filter-button";
import { sizeQuery } from "../../lists/page-size";
import { readSize } from "../../lists/read-size";
import { readPage, readState, type TableState } from "../../lists/table-state";
import { columnsFor, compareGrades, loadColumns } from "../../student-filters";
import { listHref, loadStudents, StudentResults } from "../../student-list";
import { type BellRow, gradesBetween } from "../bell-rows";
import RowTimes from "../row-times";
import { formatGrades } from "../format-grades";

export const metadata: Metadata = {
  title: "School | Portal",
};

type School = Bells & {
  bell_source: "simple" | "rows";
  period_rows: BellRow[];
  day_rows: BellRow[];
} & Record<"school_id" | "school_name" | "district_name", string> &
  Record<
    | "school_level"
    | "lowest_grade"
    | "highest_grade"
    | "city"
    | "state"
    | "zip_code",
    string | null
  >;

async function loadSchool(
  user: User,
  id: string,
  state: TableState,
  page: number,
  size: number,
) {
  const params: unknown[] = [id];
  const [schools, grades, students, columns] = await Promise.all([
    query<School>(
      `SELECT sc.*, d.district_name
       FROM public.schools sc JOIN public.districts d USING (district_id)
       WHERE sc.school_id = $1
         AND ${visibleSchools(user, "sc.school_id", params)}`,
      params,
    ),
    query<{ grade: string; count: number }>(
      `SELECT grade_level AS grade, count(*)::int AS count FROM (
         SELECT DISTINCT ON (student_uuid) school_id, grade_level
         FROM public.enrollments
         ORDER BY student_uuid, entry_date DESC, enrollment_id
       ) latest WHERE school_id = $1 GROUP BY grade_level`,
      [id],
    ),
    loadStudents(
      user,
      { ...state, filters: { ...state.filters, school: [id] } },
      page,
      size,
    ),
    loadColumns(user),
  ]);
  return {
    school: schools.rows[0],
    grades: grades.rows.sort((a, b) => compareGrades(a.grade, b.grade)),
    students,
    // Everyone here is at this school, so there's no need to choose it.
    columns: columns.filter(({ key }) => key !== "school"),
  };
}

/** When a school's periods meet. Everyone's calendar follows it. */
function ClassTimes({ school, canEdit }: { school: School; canEdit: boolean }) {
  const isDaily = school.bell_schedule === "daily";
  // Elementary classes last all day, so they have no periods.
  const grades = gradesBetween(school.lowest_grade, school.highest_grade);
  const withPeriods = grades.some(hasPeriods);
  const hasElementary = !grades.every(hasPeriods);
  const usesRows = school.bell_source === "rows";
  return (
    <section className="mt-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <h2 className="mb-1 text-lg font-semibold">Class times</h2>
      {hasElementary &&
        (school.day_rows.length > 0 ? (
          <div className="mt-2 mb-4">
            {withPeriods && (
              <p className="mb-2 text-sm font-semibold">Elementary grades</p>
            )}
            <RowTimes rows={school.day_rows} />
          </div>
        ) : (
          <p className={mutedClass}>
            The elementary grades&apos; daily schedule isn&apos;t set yet.
          </p>
        ))}
      {withPeriods && usesRows && (
        <div className="mt-2">
          <RowTimes rows={school.period_rows} schedule={school.bell_schedule} />
        </div>
      )}
      {withPeriods && !usesRows && (
        <p className={mutedClass}>
          {`${isDaily ? "Every period meets every day" : "Odd and even periods take turns, one school day each"}, from ${formatClock(school.first_class_at)}, for ${school.class_minutes} minutes each.`}
        </p>
      )}
      {canEdit && (
        <Link
          href="/dashboard/schedules/times"
          className={`mt-3 inline-block text-sm ${linkClass}`}
        >
          Change class times
        </Link>
      )}
    </section>
  );
}

/** IDs can hold any text, and arrive as they're written in the URL. */
function decodeId(id: string) {
  try {
    return decodeURIComponent(id);
  } catch {
    return id;
  }
}

async function SchoolDetails({
  params,
  searchParams,
}: PageProps<"/dashboard/schools/[id]">) {
  const user = await requireUser();
  if (!can(user, "schools")) return <NoAccess />;

  const [{ id: urlId }, urlParams] = await Promise.all([params, searchParams]);
  const id = decodeId(urlId);
  const state = readState(
    urlParams,
    columnsFor(user).filter(({ key }) => key !== "school"),
  );
  const data = await loadSchool(
    user,
    id,
    state,
    readPage(urlParams.page),
    await readSize("students", urlParams.rows),
  ).catch((error: Error) => {
    console.error("Loading a school failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this school. Please try again later.
      </p>
    );
  }

  const { school, grades, students, columns } = data;
  if (!school) notFound();
  // All of them, whatever the list below is filtered by.
  const total = grades.reduce((sum, { count }) => sum + count, 0);
  const hasStudents = total > 0;

  const cityLine = [
    school.city,
    [school.state, school.zip_code].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  const details = {
    Students: total.toLocaleString("en-US"),
    Level: school.school_level ?? "—",
    Grades: formatGrades(school.lowest_grade, school.highest_grade),
    Location: cityLine || "—",
    District: school.district_name,
    "School ID": school.school_id,
  };
  const path = `/dashboard/schools/${encodeURIComponent(id)}`;
  const cardClass =
    "rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950";

  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight break-words">
        {school.school_name}
      </h1>
      <div className="grid items-start gap-4 md:grid-cols-2">
        <section className={cardClass}>
          <h2 className="mb-3 text-lg font-semibold">Details</h2>
          <dl className="grid grid-cols-2 gap-4 text-sm">
            {Object.entries(details).map(([label, value]) => (
              <div key={label}>
                <dt className="text-zinc-600 dark:text-zinc-400">{label}</dt>
                <dd className="mt-0.5 font-medium break-words">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
        {grades.length > 0 && (
          <section className={cardClass}>
            <h2 className="mb-3 text-lg font-semibold">Students by grade</h2>
            <BarList
              bars={grades.map(({ grade, count }) => ({
                label: grade === "K" ? "Kindergarten" : `Grade ${grade}`,
                count,
                href: listHref({ filters: { school: [id], grade: [grade] } }),
              }))}
            />
          </section>
        )}
      </div>
      <ClassTimes
        school={school}
        canEdit={canSeeSchedules(user) && canChangeTimes(user)}
      />
      {can(user, "students") && (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <h2 className="mr-4 text-xl font-semibold">Students</h2>
            {hasStudents && (
              <FilterButton
                path={path}
                state={state}
                columns={columns}
                keep={sizeQuery(students.size)}
              />
            )}
            {hasStudents && (
              <Link
                href={listHref({ filters: { school: [id] } })}
                className="ml-auto text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Search these students by name
              </Link>
            )}
          </div>
          {!hasStudents ? (
            <p>No students are enrolled here yet.</p>
          ) : (
            <StudentResults
              user={user}
              data={students}
              columns={columns}
              state={state}
              path={path}
            />
          )}
        </section>
      )}
    </>
  );
}

export default function SchoolPage({
  params,
  searchParams,
}: PageProps<"/dashboard/schools/[id]">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Link
          href="/dashboard/schools"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← All schools
        </Link>
        <Suspense fallback={<p>Loading…</p>}>
          <SchoolDetails params={params} searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
