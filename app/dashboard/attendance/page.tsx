import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import {
  daysForAda,
  isChronicallyAbsent,
  isTruant,
  loadSummaries,
  percent,
} from "../../lib/attendance";
import { isFamily } from "../../lib/permissions";
import { reportingPeriods, schoolMonths } from "../../lib/school-calendar";
import { can, requireUser, type User } from "../../lib/session";
import AttendanceChart from "./attendance-chart";
import { loadChartData, loadTeachers } from "./chart-data";
import type { ChartQuery } from "./chart-options";
import Allowed, { NoAccess } from "../allowed";
import { loadScope, restrictChart } from "./scope";
import { canReview } from "./absences/data";
import WaitingNotice from "./absences/waiting-notice";
import { canSeeMissing } from "./missing/data";
import MissingNotice from "./missing/missing-notice";

export const metadata: Metadata = {
  title: "Attendance | Portal",
};

const cardClass =
  "rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950";
const selectClass =
  "h-10 max-w-full rounded-lg border border-zinc-400 bg-white px-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950";
const buttonClass =
  "inline-flex h-10 cursor-pointer items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900";

type Scope = NonNullable<Awaited<ReturnType<typeof loadScope>>>;

async function ChartSection({ scope, user }: { scope: Scope; user: User }) {
  const { district, school, schools, schoolYear, yearRanges, today } = scope;
  const { from, to } = yearRanges.find((year) => year.label === schoolYear)!;
  const query: ChartQuery = {
    districtId: district.district_id,
    groupBy: "week",
    from,
    to,
    schoolId: school?.school_id ?? "",
    grade: "",
    teacherId: scope.teacherId ?? "",
  };
  const allowed = await restrictChart(user, query);
  if (!allowed) return <NoAccess />;
  const [result, teachers] = await Promise.all([
    loadChartData(allowed, today),
    loadTeachers(district.district_id).catch((error: Error) => {
      console.error("Loading teachers failed:", error.message);
      return [];
    }),
  ]);
  return (
    <AttendanceChart
      key={JSON.stringify(query)}
      look={user.chart}
      initialQuery={query}
      initialResult={result}
      schools={schools.map(({ school_id, school_name }) => ({
        school_id,
        school_name,
      }))}
      teachers={teachers.filter((teacher) =>
        schools.some((item) => item.school_id === teacher.school_id),
      )}
      canSeeAllSchools={scope.canSeeAllSchools}
      isTeacher={scope.teacherId !== undefined}
      ranges={[
        {
          label: "All years",
          from: yearRanges[yearRanges.length - 1].from,
          to: today,
        },
        ...yearRanges,
      ]}
    />
  );
}

async function Overview({
  searchParams,
}: Pick<PageProps<"/dashboard/attendance">, "searchParams">) {
  const user = await requireUser();
  if (isFamily(user.group) || !can(user, "attendance")) return <NoAccess />;

  const params = await searchParams;
  const data = await loadScope(user, params)
    .then(async (scope) => {
      if (!scope) return { scope, rows: [] };
      const rows = await loadSummaries({
        districtId: scope.district.district_id,
        schoolYear: scope.schoolYear,
        schoolId: scope.school?.school_id,
        teacherId: scope.teacherId,
        to: scope.today,
      });
      return { scope, rows };
    })
    .catch((error: Error) => {
      console.error("Loading attendance failed:", error.message);
      return null;
    });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load attendance. Please try again later.
      </p>
    );
  }
  const { scope, rows } = data;
  if (!scope) {
    return <p>There&apos;s no school or school calendar to show yet.</p>;
  }

  const { district, districts, school, schools, schoolYear, years } = scope;
  const query = {
    district: district.district_id,
    year: schoolYear,
    ...(school && { school: school.school_id }),
  };
  const reportUrl = (report: string, extra: Record<string, string> = {}) =>
    `/dashboard/attendance/reports/${report}?${new URLSearchParams({ ...query, ...extra })}`;
  const expected = rows.reduce((sum, row) => sum + row.expected, 0);
  const attended = rows.reduce((sum, row) => sum + daysForAda(row), 0);
  const chronic = rows.filter(isChronicallyAbsent).length;
  const truant = rows.filter(isTruant).length;
  const totals = [
    [
      "Attendance rate",
      percent(attended, expected),
      "Days attended out of days enrolled",
    ],
    [
      "Chronically absent",
      percent(chronic, rows.length),
      `${chronic.toLocaleString("en-US")} students missed 10% or more`,
    ],
    [
      "Truant",
      percent(truant, rows.length),
      `${truant.toLocaleString("en-US")} students with 3 or more unexcused`,
    ],
  ];
  const missingCodes =
    !district.state_code || schools.some((item) => !item.state_code);
  const grades = [...new Set(rows.map((row) => row.grade_level))].sort(
    (a, b) => (Number(a) || 0) - (Number(b) || 0),
  );

  return (
    <>
      {canReview(user) && (
        <Suspense>
          <WaitingNotice user={user} isAlways />
        </Suspense>
      )}
      {canSeeMissing(user) && (
        <Suspense>
          <MissingNotice user={user} isAlways />
        </Suspense>
      )}
      <Form
        key={JSON.stringify(query)}
        action="/dashboard/attendance"
        className="mb-6 flex flex-wrap items-end gap-3"
      >
        {districts.length > 1 && (
          <label className="flex flex-col gap-1 text-sm font-medium">
            District
            <select
              name="district"
              defaultValue={district.district_id}
              className={selectClass}
            >
              {districts.map((item) => (
                <option key={item.district_id} value={item.district_id}>
                  {item.district_name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          School year
          <select name="year" defaultValue={schoolYear} className={selectClass}>
            {years.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
        <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
          School
          <select
            name="school"
            defaultValue={school?.school_id ?? ""}
            className={selectClass}
          >
            {scope.canSeeAllSchools && <option value="">All schools</option>}
            {schools.map((item) => (
              <option key={item.school_id} value={item.school_id}>
                {item.school_name}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" className={buttonClass}>
          Show
        </button>
      </Form>

      <div className="grid gap-4 sm:grid-cols-3">
        {totals.map(([label, value, detail]) => (
          <div key={label} className={cardClass}>
            <p className="text-sm text-zinc-600 dark:text-zinc-400">{label}</p>
            <p className="mt-1 text-3xl font-semibold">{value}</p>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              {detail}
            </p>
          </div>
        ))}
      </div>

      <h2 className="mt-10 mb-4 text-xl font-semibold">Explore attendance</h2>
      <section aria-label="Attendance chart" className={cardClass}>
        <Suspense fallback={<p className="min-h-80">Loading chart…</p>}>
          <ChartSection scope={scope} user={user} />
        </Suspense>
      </section>

      {can(user, "reports") && (
        <>
          <h2 className="mt-10 mb-2 text-xl font-semibold">State reporting</h2>
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            Reports cover {school?.school_name ?? "all schools"} in {schoolYear}
            . California takes attendance online, not as PDFs. Use the PDFs to
            check, sign and keep on file.
            {canSeeMissing(user) && (
              <>
                {" "}
                Students count as present on days nobody took attendance, so
                check{" "}
                <Link
                  href="/dashboard/attendance/missing"
                  className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                >
                  missing attendance
                </Link>{" "}
                first.
              </>
            )}
          </p>
          <div className="grid gap-4 md:grid-cols-2">
            <section className={cardClass}>
              <h3 className="font-semibold">Average daily attendance (ADA)</h3>
              <p className="mt-1 mb-4 text-sm text-zinc-600 dark:text-zinc-400">
                ADA by grade span, to type into the state&apos;s PADC website
                for each reporting period.
              </p>
              <div className="flex flex-wrap gap-2">
                {reportingPeriods.map((period) => (
                  <a
                    key={period}
                    href={reportUrl("ada", { period })}
                    target="_blank"
                    className={buttonClass}
                  >
                    {period} PDF
                  </a>
                ))}
              </div>
            </section>
            <section className={cardClass}>
              <h3 className="font-semibold">CALPADS absence summary</h3>
              <p className="mt-1 mb-4 text-sm text-zinc-600 dark:text-zinc-400">
                Each student&apos;s totals for the End-of-Year 3 submission.
                Upload the file to CALPADS, and keep the PDF.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                {missingCodes ? (
                  <span className="text-sm">
                    Add the{" "}
                    <Link
                      href="/dashboard/attendance/codes"
                      className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                    >
                      state codes
                    </Link>{" "}
                    to get the file.
                  </span>
                ) : (
                  <a href={reportUrl("calpads")} className={buttonClass}>
                    CALPADS file
                  </a>
                )}
                <a
                  href={reportUrl("absence-summary")}
                  target="_blank"
                  className={buttonClass}
                >
                  PDF
                </a>
              </div>
            </section>
            <section className={cardClass}>
              <h3 className="font-semibold">Chronic absenteeism and truancy</h3>
              <p className="mt-1 mb-4 text-sm text-zinc-600 dark:text-zinc-400">
                Counts and rates by grade and school.
              </p>
              <a
                href={reportUrl("absenteeism")}
                target="_blank"
                className={buttonClass}
              >
                PDF
              </a>
            </section>
            <section className={cardClass}>
              <h3 className="font-semibold">Monthly register</h3>
              <p className="mt-1 mb-4 text-sm text-zinc-600 dark:text-zinc-400">
                Day-by-day attendance for one grade, to sign and keep for
                audits.
              </p>
              {school ? (
                <form
                  action="/dashboard/attendance/reports/register"
                  target="_blank"
                  className="flex flex-wrap items-center gap-2"
                >
                  {Object.entries(query).map(([name, value]) => (
                    <input key={name} type="hidden" name={name} value={value} />
                  ))}
                  <select
                    name="grade"
                    aria-label="Grade"
                    className={selectClass}
                  >
                    {grades.map((grade) => (
                      <option key={grade} value={grade}>
                        {grade === "K" ? "Kindergarten" : `Grade ${grade}`}
                      </option>
                    ))}
                  </select>
                  <select
                    name="month"
                    aria-label="School month"
                    className={selectClass}
                  >
                    {schoolMonths(scope.days)
                      .filter((month) => month.from <= scope.today)
                      .map((month, index) => (
                        <option key={month.from} value={index + 1}>
                          {month.label}: {month.from} to {month.to}
                        </option>
                      ))}
                  </select>
                  <button type="submit" className={buttonClass}>
                    PDF
                  </button>
                </form>
              ) : (
                <p className="text-sm">
                  Choose a school above to print a register.
                </p>
              )}
            </section>
          </div>
        </>
      )}
      {can(user, "edit_schools") && (
        <p className="mt-6 text-sm">
          <Link
            href="/dashboard/attendance/codes"
            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            Edit state codes
          </Link>
        </p>
      )}
    </>
  );
}

export default function AttendancePage({
  searchParams,
}: PageProps<"/dashboard/attendance">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Attendance</h1>
          <Allowed permission="take_attendance">
            <Link
              href="/dashboard/attendance/daily"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Take attendance
            </Link>
          </Allowed>
        </div>
        <Suspense fallback={<p>Loading attendance…</p>}>
          <Overview searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
