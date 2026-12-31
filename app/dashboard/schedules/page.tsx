import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { canSeeSchedules } from "../../lib/access";
import { hasPeriods } from "../../lib/attendance-kinds";
import { requireUser } from "../../lib/session";
import { NoAccess, setupMessage } from "../allowed";
import { inputClass, mutedClass, secondaryClass } from "../grades/styles";
import { compareGrades } from "../student-filters";
import {
  type Choices,
  loadSchedule,
  loadSchools,
  periodsOf,
  scheduleHref,
  withoutHomerooms,
} from "./data";
import HomeroomView from "./homeroom-view";
import { failed, LoadError } from "./parts";
import Moves from "./moves";
import PeriodView from "./period-view";
import { chooseSchool } from "./school-picker";
import StudentView from "./student-view";

export const metadata: Metadata = {
  title: "Schedules | Portal",
};

function Select({
  name,
  label,
  value = "",
  empty,
  options,
}: {
  name: string;
  label: string;
  value?: string;
  /** The first choice, for when nothing is chosen. */
  empty: string;
  options: { value: string; label: string }[];
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      <select name={name} defaultValue={value} className={inputClass}>
        <option value="">{empty}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

async function Schedules({
  searchParams,
}: Pick<PageProps<"/dashboard/schedules">, "searchParams">) {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;

  const requested = await searchParams;
  const schools = await loadSchools(user).catch(failed);
  if (!schools) return <LoadError />;
  if (schools.length === 0) return <p>There are no schools yet.</p>;
  const school = chooseSchool(schools, requested.school);
  const everything =
    school && (await loadSchedule(school.school_id).catch(failed));
  if (school && !everything) return <LoadError />;

  // A K-8 school has all three views. Others have only what fits them.
  const view = !school?.has_periods
    ? school && "elementary"
    : requested.view === "students"
      ? "students"
      : requested.view === "elementary" && school.has_homerooms
        ? "elementary"
        : undefined;
  const schedule =
    everything && school.has_homerooms && view !== "elementary"
      ? withoutHomerooms(everything)
      : everything;

  // A teacher or grade from another school is ignored.
  const grades = [
    ...new Set(schedule?.students.map((student) => student.grade)),
  ]
    .filter(hasPeriods)
    .sort(compareGrades);
  const teacher = schedule?.teachers.find(
    ({ teacher_id }) => teacher_id === requested.teacher,
  )?.teacher_id;
  const grade = grades.find((item) => item === requested.grade);
  const period =
    schedule &&
    periodsOf(schedule).find((item) => String(item) === requested.period);

  const search =
    typeof requested.q === "string" ? requested.q.trim().slice(0, 100) : "";

  return (
    <>
      {(schools.length > 1 || schools[0].has_periods) && (
        <Form
          key={[school?.school_id, view, teacher, grade, search].join()}
          action="/dashboard/schedules"
          className="mb-6 flex flex-wrap items-end gap-3"
        >
          {schools.length > 1 ? (
            <Select
              name="school"
              label="School"
              value={school?.school_id}
              empty="Choose a school"
              options={schools.map((item) => ({
                value: item.school_id,
                label: item.school_name,
              }))}
            />
          ) : (
            <input type="hidden" name="school" value={schools[0].school_id} />
          )}
          {view && <input type="hidden" name="view" value={view} />}
          {view !== "elementary" && schedule && (
            <>
              {view ? (
                <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
                  Name or ID
                  <input
                    name="q"
                    type="search"
                    defaultValue={search}
                    className={inputClass}
                  />
                </label>
              ) : (
                <Select
                  name="teacher"
                  label="Teacher"
                  value={teacher}
                  empty="All teachers"
                  options={schedule.teachers.map((item) => ({
                    value: item.teacher_id,
                    label: item.name,
                  }))}
                />
              )}
              <Select
                name="grade"
                label="Grade"
                value={grade}
                empty="All grades"
                options={grades.map((item) => ({
                  value: item,
                  label: `Grade ${item}`,
                }))}
              />
            </>
          )}
          <button type="submit" className={secondaryClass}>
            {view === "students" ? "Show students" : "Show classes"}
          </button>
        </Form>
      )}
      {school && schedule ? (
        <>
          <p className={`mb-4 ${mutedClass}`}>
            {school.school_name} · {schedule.year}
          </p>
          {school.has_periods && (
            <nav aria-label="View" className="mb-6 flex gap-2">
              {(
                [
                  ...(school.has_homerooms ? ["elementary"] : []),
                  undefined,
                  "students",
                ] as Choices["view"][]
              ).map((item) => (
                <Link
                  key={item ?? ""}
                  href={scheduleHref(school.school_id, { view: item, grade })}
                  aria-current={item === view ? "page" : undefined}
                  className={`rounded-lg px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                    item === view
                      ? "bg-blue-600 text-white"
                      : "hover:bg-zinc-200 dark:hover:bg-zinc-900"
                  }`}
                >
                  {item === "elementary"
                    ? "Elementary"
                    : item
                      ? "By student"
                      : "By period"}
                </Link>
              ))}
            </nav>
          )}
          {view === "students" ? (
            <>
              <StudentView
                key={school.school_id}
                schedule={schedule}
                grade={grade}
                search={search}
              />
              <Moves user={user} schoolId={school.school_id} />
            </>
          ) : !view ? (
            <PeriodView
              schoolId={school.school_id}
              schedule={schedule}
              choices={{ teacher, grade, period }}
            />
          ) : (
            <HomeroomView
              user={user}
              schoolId={school.school_id}
              schedule={schedule}
              requestedGrade={requested.grade}
            />
          )}
        </>
      ) : (
        <p>Choose a school to see its classes.</p>
      )}
    </>
  );
}

export default function SchedulesPage({
  searchParams,
}: PageProps<"/dashboard/schedules">) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Schedules</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Schedules searchParams={searchParams} />
      </Suspense>
    </>
  );
}
