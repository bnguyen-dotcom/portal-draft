import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { visibleSchools } from "../../../lib/access";
import { query } from "../../../lib/db";
import { can, requireUser, type User } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import BarList from "../../bar-list";
import { type Bells, formatTime } from "../../calendar/days";
import { mutedClass } from "../../grades/styles";
import { compareGrades } from "../../student-filters";
import { listHref, loadStudents, StudentTable } from "../../student-list";
import { saveBells } from "../actions";
import BellsForm from "../bells-form";
import { formatGrades } from "../format-grades";

export const metadata: Metadata = {
  title: "School | Portal",
};

type School = Bells & Record<"school_id" | "school_name" | "district_name", string> &
  Record<
    | "school_level"
    | "lowest_grade"
    | "highest_grade"
    | "city"
    | "state"
    | "zip_code",
    string | null
  >;

async function loadSchool(user: User, id: string) {
  const params: unknown[] = [id];
  const [schools, grades, students] = await Promise.all([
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
    loadStudents(user, "", { school: id }, 1),
  ]);
  return {
    school: schools.rows[0],
    grades: grades.rows.sort((a, b) => compareGrades(a.grade, b.grade)),
    students,
  };
}

/** When a school's periods meet. Everyone's calendar follows it. */
function ClassTimes({ school, canEdit }: { school: School; canEdit: boolean }) {
  const [hour, minute] = school.first_class_at.split(":").map(Number);
  const isDaily = school.bell_schedule === "daily";
  return (
    <section className="mt-4 rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <h2 className="mb-1 text-lg font-semibold">Class times</h2>
      <p className={`mb-4 ${mutedClass}`}>
        {canEdit
          ? "Everyone's calendar follows this. With odd and even days, periods 1, 3 and 5 meet one school day, and 2, 4 and 6 the next. The times allow 5 minutes between classes and 35 for lunch."
          : `${isDaily ? "Every period meets every day" : "Odd and even periods take turns, one school day each"}, from ${formatTime(hour * 60 + minute)}, for ${school.class_minutes} minutes each.`}
      </p>
      {canEdit && (
        <BellsForm save={saveBells.bind(null, school.school_id)} bells={school} />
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
}: Pick<PageProps<"/dashboard/schools/[id]">, "params">) {
  const user = await requireUser();
  if (!can(user, "schools")) return <NoAccess />;

  const id = decodeId((await params).id);
  const data = await loadSchool(user, id).catch((error: Error) => {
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

  const { school, grades, students } = data;
  if (!school) notFound();

  const cityLine = [
    school.city,
    [school.state, school.zip_code].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  const details = {
    Students: students.total.toLocaleString("en-US"),
    Level: school.school_level ?? "—",
    Grades: formatGrades(school.lowest_grade, school.highest_grade),
    Location: cityLine || "—",
    District: school.district_name,
    "School ID": school.school_id,
  };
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
                href: listHref("", { school: id, grade }),
              }))}
            />
          </section>
        )}
      </div>
      {/* Elementary classes last all day, so they have no periods. */}
      {!(Number(school.highest_grade) <= 5) && (
        <ClassTimes school={school} canEdit={can(user, "edit_schools")} />
      )}
      {can(user, "students") && (
        <section className="mt-10">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-xl font-semibold">Students</h2>
            {students.total > 0 && (
              <Link
                href={listHref("", { school: id })}
                className="text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Search and filter these students
              </Link>
            )}
          </div>
          {students.total === 0 ? (
            <p>No students are enrolled here yet.</p>
          ) : (
            <>
              <StudentTable
                user={user}
                rows={students.rows}
                photoUrls={students.photoUrls}
              />
              {students.total > students.rows.length && (
                <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
                  Showing the first {students.rows.length} of{" "}
                  {students.total.toLocaleString("en-US")}.
                </p>
              )}
            </>
          )}
        </section>
      )}
    </>
  );
}

export default function SchoolPage({
  params,
}: PageProps<"/dashboard/schools/[id]">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-5xl">
        <Link
          href="/dashboard/schools"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← All schools
        </Link>
        <Suspense fallback={<p>Loading…</p>}>
          <SchoolDetails params={params} />
        </Suspense>
      </div>
    </main>
  );
}
