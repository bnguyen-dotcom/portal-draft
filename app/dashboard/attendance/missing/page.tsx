import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { canSeeSchedules } from "../../../lib/access";
import { can, requireUser, type User } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { formatDay } from "../../calendar/days";
import {
  inputClass,
  linkClass,
  mutedClass,
  secondaryClass,
} from "../../grades/styles";
import DataTable from "../../lists/data-table";
import { type Column, isDay } from "../../lists/table-state";
import { loadScope } from "../scope";
import { canSeeMissing, type ClassDay, loadClassDays } from "./data";

export const metadata: Metadata = {
  title: "Missing attendance | Portal",
};

/** How many school days the second list goes back. */
const LATEST = 10;

const longDay = (day: string) =>
  formatDay(day, {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const gradeOrder = (grade: string) => Number(grade) || 0;

const failed = (error: Error) => {
  console.error("Loading missing attendance failed:", error.message);
  return undefined;
};
const error = (
  <p role="alert" className="text-red-600 dark:text-red-400">
    Couldn&apos;t load this. Please try again later.
  </p>
);

const classColumns: Column[] = [
  { key: "teacher", label: "Teacher" },
  { key: "class", label: "Class" },
  { key: "grade", label: "Grade" },
  { key: "room", label: "Room" },
  { key: "missing", label: "Students not taken", type: "number" },
  { key: "school", label: "School", pick: true },
  { key: "open", label: "Attendance", plain: true },
];

function ClassList({ classes, user }: { classes: ClassDay[]; user: User }) {
  return (
    <DataTable
      columns={classColumns}
      rows={classes.map((item) => {
        const grades = item.grades
          .toSorted((a, b) => gradeOrder(a) - gradeOrder(b))
          .join(", ");
        const name = !item.class_id
          ? "No class"
          : item.period === null
            ? "Homeroom"
            : `Period ${item.period}: ${item.course_name}`;
        const link = item.class_id
          ? can(user, "take_attendance") && {
              href: `/dashboard/attendance/daily?class=${item.class_id}&day=${item.day}`,
              label: "Take attendance",
            }
          : canSeeSchedules(user) && {
              href: "/dashboard/schedules",
              label: "Give them a class",
            };
        const cells = [
          item.teacher,
          name,
          grades,
          item.room,
          item.missing === item.students
            ? item.missing
            : `${item.missing} of ${item.students}`,
          item.school_name,
          link && (
            <Link
              key="open"
              href={link.href}
              aria-label={`${link.label}: ${item.teacher ?? item.school_name}, ${name}`}
              className={`whitespace-nowrap ${linkClass}`}
            >
              {link.label}
            </Link>
          ),
        ];
        return {
          id: item.class_id ?? item.school_id,
          values: [
            item.teacher,
            name,
            grades,
            item.room,
            item.missing,
            item.school_name,
            null,
          ],
          cells: cells.map((cell) => cell || "—"),
        };
      })}
    />
  );
}

const dayColumns: Column[] = [
  { key: "day", label: "Day", type: "date" },
  { key: "missing", label: "Classes not taken", type: "number" },
  { key: "classes", label: "Classes", type: "number" },
];

async function LatestDays({
  user,
  schoolId,
}: {
  user: User;
  schoolId?: string;
}) {
  const classes = await loadClassDays(user, {
    latest: LATEST,
    schoolId,
  }).catch(failed);
  if (!classes) return error;
  return (
    <DataTable
      columns={dayColumns}
      rows={[...Map.groupBy(classes, ({ day }) => day)].map(([day, own]) => {
        const missing = own.filter((item) => item.missing > 0).length;
        const query = new URLSearchParams({
          ...(schoolId && { school: schoolId }),
          day,
        });
        return {
          id: day,
          values: [day, missing, own.length],
          cells: [
            <Link
              key="day"
              href={`/dashboard/attendance/missing?${query}`}
              className={linkClass}
            >
              {longDay(day)}
            </Link>,
            missing === 0 ? "None" : missing,
            own.length,
          ],
        };
      })}
    />
  );
}

async function Missing({
  searchParams,
}: Pick<PageProps<"/dashboard/attendance/missing">, "searchParams">) {
  const user = await requireUser();
  if (!canSeeMissing(user)) return <NoAccess />;

  const params = await searchParams;
  const requested =
    typeof params.day === "string" && isDay(params.day)
      ? params.day
      : undefined;
  // The day decides the school year.
  const startYear =
    requested &&
    Number(requested.slice(0, 4)) - (requested.slice(5) < "07-01" ? 1 : 0);
  const scope = await loadScope(user, {
    ...params,
    year: startYear ? `${startYear}-${startYear + 1}` : undefined,
  }).catch(failed);
  if (scope === undefined) return error;
  if (scope === null) return <p>There&apos;s no school calendar yet.</p>;

  const { schools, days, today } = scope;
  // Unlike scope.school, this is empty until they choose one.
  const school = schools.find(({ school_id }) => school_id === params.school);
  const past = days.filter((day) => day <= today);
  const day = requested ?? past[past.length - 1];
  const isSchoolDay = past.includes(day);
  const classes = isSchoolDay
    ? await loadClassDays(user, { day, schoolId: school?.school_id }).catch(
        failed,
      )
    : [];
  if (!classes) return error;
  const missing = classes.filter((item) => item.missing > 0);
  const students = missing.reduce((sum, item) => sum + item.missing, 0);

  return (
    <>
      <Form
        key={`${school?.school_id} ${day}`}
        action="/dashboard/attendance/missing"
        className="mb-6 flex flex-wrap items-end gap-3"
      >
        {schools.length > 1 && (
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            School
            <select
              name="school"
              defaultValue={school?.school_id ?? ""}
              className={inputClass}
            >
              <option value="">All schools</option>
              {schools.map((item) => (
                <option key={item.school_id} value={item.school_id}>
                  {item.school_name}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className="flex flex-col gap-1 text-sm font-medium">
          Date
          <input
            type="date"
            name="day"
            required
            defaultValue={day}
            max={today}
            className={inputClass}
          />
        </label>
        <button type="submit" className={secondaryClass}>
          Show
        </button>
      </Form>

      <h2 className="mb-2 text-xl font-semibold">
        {day === today ? `Today, ${longDay(day)}` : longDay(day)}
      </h2>
      {!isSchoolDay ? (
        <p>
          {day > today
            ? "That day hasn't happened yet."
            : "That wasn't a school day."}
        </p>
      ) : classes.length === 0 ? (
        <p>There were no classes that day.</p>
      ) : missing.length === 0 ? (
        <p>Attendance was taken for every class.</p>
      ) : (
        <>
          <p className="mb-4">
            {missing.length.toLocaleString("en-US")} of{" "}
            {classes.length.toLocaleString("en-US")}{" "}
            {classes.length === 1 ? "class" : "classes"} not taken, with{" "}
            {students.toLocaleString("en-US")}{" "}
            {students === 1 ? "student" : "students"}.
          </p>
          <ClassList classes={missing} user={user} />
        </>
      )}

      <h2 className="mt-10 mb-4 text-xl font-semibold">
        Last {LATEST} school days
      </h2>
      <Suspense
        key={school?.school_id ?? ""}
        fallback={<p>Loading earlier days…</p>}
      >
        <LatestDays user={user} schoolId={school?.school_id} />
      </Suspense>
    </>
  );
}

export default function MissingPage({
  searchParams,
}: PageProps<"/dashboard/attendance/missing">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Link
          href="/dashboard/attendance"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← Attendance
        </Link>
        <h1 className="mb-2 text-3xl font-semibold tracking-tight">
          Missing attendance
        </h1>
        <p className={`mb-6 max-w-2xl ${mutedClass}`}>
          Students count as present until someone marks them absent, so a class
          nobody checked looks like perfect attendance. In middle and high
          school, each student&apos;s first class of the day takes it.
        </p>
        <Suspense fallback={<p>Loading…</p>}>
          <Missing searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
