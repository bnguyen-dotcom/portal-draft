import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { hasPeriods, PERIODS } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import { requireUser } from "../../../lib/session";
import { NoAccess, setupMessage } from "../../allowed";
import { boxClass, linkClass, mutedClass } from "../../grades/styles";
import DataTable from "../../lists/data-table";
import type { Column } from "../../lists/table-state";
import { compareGrades } from "../../student-filters";
import { canManageSchedule } from "../access";
import { loadSchools, type School } from "../data";
import { RemoveButton } from "../manage-forms";
import { countStudents, failed, formatRoom, LoadError } from "../parts";
import SchoolPicker, { chooseSchool } from "../school-picker";
import { countBlocks, countWarnings } from "./check";
import CheckView from "./check-view";
import { planStep, steps } from "./move-up";
import PlaceView from "./place-view";
import {
  type DistrictPlan,
  type DistrictSchool,
  gradesBySchool,
  loadChecks,
  loadDistrictSchools,
  loadNextStudents,
  loadPlannedClasses,
  loadPlans,
  loadThisYear,
  loadTotals,
  type PlannedClass,
  type SchoolTotals,
} from "./plan";
import {
  removePlan,
  removePlannedClass,
  savePlannedClass,
  startPlan,
} from "./plan-actions";
import { PlannedForm, StartButton } from "./plan-forms";
import Publish from "./publish";
import StudentList from "./student-list";

export const metadata: Metadata = {
  title: "Next year | Portal",
};

const PATH = "/dashboard/schedules/next-year";
type View = "students" | "places" | "check";
const pageHref = (school?: string, view?: View) =>
  `${PATH}${school ? `?${new URLSearchParams({ school, ...(view && { view }) })}` : ""}`;
const warnClass = "font-medium text-amber-700 dark:text-amber-400";

async function loadTeachers(schoolId: string) {
  const { rows } = await query<{ value: string; label: string }>(
    `SELECT teacher_id AS value, last_name || ', ' || first_name AS label
     FROM public.teachers WHERE school_id = $1 AND is_active
     ORDER BY last_name, first_name, teacher_id`,
    [schoolId],
  );
  return rows;
}

async function loadCourses(schoolId: string) {
  const { rows } = await query<{ name: string }>(
    `SELECT DISTINCT course_name AS name FROM public.classes
       WHERE school_id = $1 AND period IS NOT NULL
     UNION
     SELECT k.course_name FROM public.courses k
     JOIN public.schools s USING (district_id)
     WHERE s.school_id = $1 AND s.lowest_grade ~ '^(9|1[0-2])$'
     ORDER BY 1`,
    [schoolId],
  );
  return rows.map(({ name }) => name);
}

/** The draft before it exists: what starting it does. */
function NotStarted({
  plan,
  canStart,
}: {
  plan: DistrictPlan;
  canStart: boolean;
}) {
  return (
    <section className={`mb-6 p-5 ${boxClass}`}>
      <h2 className="mb-2 text-lg font-semibold">
        {plan.school_year} isn&apos;t started yet
      </h2>
      {canStart ? (
        <>
          <p className="mb-4 max-w-2xl text-sm">
            Starting copies this year&apos;s classes, teachers, rooms, periods
            and seats for every school in {plan.district_name}, and moves every
            student up a grade. Then each school can change its own part. This
            year stays as it is, and families and teachers won&apos;t see the
            draft.
          </p>
          <StartButton
            start={startPlan.bind(null, plan.district_id)}
            label={`Start ${plan.school_year}`}
          />
        </>
      ) : (
        <p className="text-sm">
          District staff start it for every school. After that, you can plan
          your school&apos;s classes and students here.
        </p>
      )}
    </section>
  );
}

const overviewColumns: Column[] = [
  { key: "school", label: "School" },
  { key: "classes", label: "Classes", type: "number" },
  { key: "students", label: "Students next year", type: "number" },
  { key: "needs", label: "Still need a school", type: "number" },
  { key: "blocks", label: "Still need classes", type: "number" },
  { key: "warnings", label: "Worth a look", type: "number" },
];

/** Every school this person sees, and how far along its plan is. */
async function Overview({
  plan,
  schools,
  canStart,
}: {
  plan: DistrictPlan;
  schools: School[];
  canStart: boolean;
}) {
  const loaded = await Promise.all([
    loadChecks(plan.district_id),
    loadThisYear(plan.district_id),
  ]).catch(failed);
  if (!loaded) return <LoadError />;
  const [{ schools: checks }, thisYear] = loaded;
  const sum = (count: (school: (typeof checks)[number]) => number) =>
    checks.reduce((total, school) => total + count(school), 0);
  const seen = new Set(schools.map(({ school_id }) => school_id));
  const numberLink = (count: number, school: string, view: View) =>
    count > 0 ? (
      <Link key={view} href={pageHref(school, view)} className={linkClass}>
        {count}
      </Link>
    ) : undefined;
  return (
    <section className="mb-8">
      <h2 className="text-xl font-semibold">{plan.school_year}</h2>
      <p className={`mt-1 mb-4 ${mutedClass}`}>
        {plan.district_name} · Started by {plan.started_by}. Choose a school to
        plan it.
      </p>
      <DataTable
        columns={overviewColumns}
        rows={checks
          .filter(({ school_id }) => seen.has(school_id))
          .map(
            ({ school_id, school_name, classes, students, check, needs }) => {
              const blocks = countBlocks(check);
              const warnings = countWarnings(check);
              return {
                id: school_id,
                values: [
                  school_name,
                  classes.length,
                  students.length,
                  needs,
                  blocks,
                  warnings,
                ],
                cells: [
                  <Link
                    key="school"
                    href={pageHref(school_id)}
                    className={linkClass}
                  >
                    {school_name}
                  </Link>,
                  undefined,
                  undefined,
                  numberLink(needs, school_id, "students"),
                  numberLink(blocks, school_id, "places"),
                  numberLink(warnings, school_id, "check"),
                ],
              };
            },
          )}
      />
      {canStart && (
        <Publish
          plan={plan}
          thisYear={thisYear}
          today={today()}
          blocks={sum(({ check, needs }) => countBlocks(check) + needs)}
          warnings={sum(({ check }) => countWarnings(check))}
        />
      )}
      {canStart && (
        <p className="mt-4 text-sm">
          To start over, you can delete the draft with every school&apos;s
          changes.{" "}
          <RemoveButton
            remove={removePlan.bind(null, plan.district_id)}
            name={`the whole ${plan.school_year} draft, for every school`}
          />
        </p>
      )}
    </section>
  );
}

/** Whether there's room: next year's students against the seats planned. */
function Room({
  grades,
  totals,
  classes,
}: {
  grades: string[];
  totals: SchoolTotals | undefined;
  classes: PlannedClass[];
}) {
  const count = (grade: string) => totals?.grades.get(grade)?.all ?? 0;
  const seatsOf = (items: PlannedClass[]) =>
    items.some(({ seat_limit }) => seat_limit === null)
      ? null
      : items.reduce((sum, { seat_limit }) => sum + (seat_limit ?? 0), 0);
  const older = grades.filter(hasPeriods);
  const needPeriods = older.reduce((sum, grade) => sum + count(grade), 0);
  const periods = [
    ...new Set([
      ...PERIODS,
      ...classes.flatMap(({ period }) => (period === null ? [] : [period])),
    ]),
  ].sort((a, b) => a - b);
  const lines = [
    ...grades
      .filter((grade) => !hasPeriods(grade))
      .map((grade) => ({
        name: `Grade ${grade}`,
        students: count(grade),
        items: classes.filter((item) => item.grades.includes(grade)),
      })),
    ...(older.length > 0
      ? periods.map((period) => ({
          name: `Period ${period}`,
          students: needPeriods,
          items: classes.filter((item) => item.period === period),
        }))
      : []),
  ];
  const cell = "py-1.5 pr-6";
  return (
    <section className={`mb-6 overflow-x-auto p-5 ${boxClass}`}>
      <h2 className="mb-1 text-lg font-semibold">Is there enough room?</h2>
      <p className={`mb-3 ${mutedClass}`}>
        {grades
          .map((grade) => {
            const incoming = totals?.grades.get(grade)?.incoming ?? 0;
            return `Grade ${grade}: ${count(grade)}${incoming ? ` (${incoming} from other schools)` : ""}`;
          })
          .join(" · ")}
      </p>
      <table className="text-left text-sm">
        <thead>
          <tr>
            {["", "Students", "Classes", "Seats", ""].map((label, index) => (
              <th key={index} scope="col" className={`${cell} font-semibold`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map(({ name, students, items }) => {
            const seats = seatsOf(items);
            const short = seats === null ? 0 : students - seats;
            return (
              <tr key={name}>
                <th
                  scope="row"
                  className={`${cell} font-medium whitespace-nowrap`}
                >
                  {name}
                </th>
                <td className={cell}>{students}</td>
                <td className={cell}>{items.length}</td>
                <td className={cell}>{seats ?? "No limit"}</td>
                <td className={`${cell} ${warnClass}`}>
                  {short > 0 && `${short} seats short`}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className={`mt-3 ${mutedClass}`}>
        New students count here once they&apos;re enrolled, so the youngest
        grade starts at 0.
      </p>
    </section>
  );
}

const classColumns: Column[] = [
  { key: "period", label: "Period", type: "number", pick: true },
  { key: "class", label: "Class" },
  { key: "teacher", label: "Teacher" },
  { key: "room", label: "Room" },
  { key: "seats", label: "Seats", type: "number" },
  { key: "change", label: "Change", plain: true, className: "min-w-40" },
];
const homeroomColumns: Column[] = [
  { key: "grade", label: "Grade", type: "grade" },
  ...classColumns.slice(2),
];

function TeacherName({ item }: { item: PlannedClass }) {
  if (!item.teacher) return <span className={warnClass}>Not chosen yet</span>;
  return (
    <>
      {item.teacher}
      {item.is_gone && <span className={warnClass}> (no longer here)</span>}
    </>
  );
}

async function SchoolClasses({
  school,
  own,
  all,
  plan,
}: {
  school: School;
  own: DistrictSchool;
  all: DistrictSchool[];
  plan: DistrictPlan;
}) {
  const id = school.school_id;
  const loaded = await Promise.all([
    loadPlannedClasses(id),
    loadTeachers(id),
    loadCourses(id),
    loadTotals(plan.district_id, gradesBySchool(all)),
  ]).catch(failed);
  if (!loaded) return <LoadError />;
  const [classes, teachers, courses, totals] = loaded;

  const homerooms = classes
    .filter(({ period }) => period === null)
    .map((item) => ({ ...item, grades: item.grades.toSorted(compareGrades) }))
    .sort((a, b) => compareGrades(a.grades[0] ?? "", b.grades[0] ?? ""));
  const byPeriod = classes.filter(({ period }) => period !== null);
  const younger = own.grades.filter((grade) => !hasPeriods(grade));
  // Seven or eight periods are possible, and one more can always be added.
  const last = Math.max(
    PERIODS.length,
    ...byPeriod.map(({ period }) => period ?? 0),
  );
  const periods = Array.from(
    { length: Math.min(last + 1, 12) },
    (_, index) => index + 1,
  );
  const homeroomTeachers = new Set(homerooms.map((item) => item.teacher_id));
  const periodTeachers = new Set(byPeriod.map((item) => item.teacher_id));
  /** The teachers a class can have, always with the one it has now. */
  const choicesFor = (item: PlannedClass | null, isHomeroom: boolean) => [
    ...(item?.is_gone && item.teacher_id && item.teacher
      ? [{ value: item.teacher_id, label: item.teacher }]
      : []),
    ...teachers.filter(
      ({ value }) =>
        value === item?.teacher_id ||
        (!homeroomTeachers.has(value) &&
          !(isHomeroom && periodTeachers.has(value))),
    ),
  ];
  const formFor = (item: PlannedClass | null, isHomeroom: boolean) => (
    <PlannedForm
      save={savePlannedClass.bind(
        null,
        id,
        isHomeroom ? "homeroom" : "class",
        item && { id: item.planned_id, version: item.version },
      )}
      teachers={choicesFor(item, isHomeroom)}
      planned={item ?? undefined}
      {...(isHomeroom ? { grades: younger } : { periods, courses })}
    />
  );
  const changeCell = (item: PlannedClass, name: string) => (
    <div key="change">
      <details>
        <summary className={`w-fit cursor-pointer ${linkClass}`}>
          Change<span className="sr-only"> {name}</span>
        </summary>
        <div className="mt-3 mb-2 max-w-md">
          {formFor(item, item.period === null)}
          <div className="mt-2">
            <RemoveButton
              remove={removePlannedClass.bind(null, id, item.planned_id)}
              name={`${name} from ${plan.school_year}`}
            />
          </div>
        </div>
      </details>
    </div>
  );

  return (
    <>
      <Room grades={own.grades} totals={totals.get(id)} classes={classes} />
      <section className={`mb-6 p-5 ${boxClass}`}>
        {school.has_periods && (
          <>
            <h2 className="mb-3 text-lg font-semibold">Add a class</h2>
            {formFor(null, false)}
          </>
        )}
        {younger.length > 0 && (
          <>
            <h2 className="mt-4 mb-3 text-lg font-semibold first:mt-0">
              Add an elementary class
            </h2>
            {formFor(null, true)}
          </>
        )}
        <p className={`mt-3 ${mutedClass}`}>
          If you haven&apos;t hired the teacher yet, leave it as “Not chosen
          yet”.
        </p>
      </section>
      {homerooms.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-semibold">Elementary classes</h2>
          <DataTable
            key={id}
            columns={homeroomColumns}
            rows={homerooms.map((item) => ({
              id: item.planned_id,
              values: [
                item.grades.join(", "),
                item.teacher,
                item.room,
                item.seat_limit,
                null,
              ],
              cells: [
                undefined,
                <TeacherName key="teacher" item={item} />,
                formatRoom(item.room),
                item.seat_limit ?? "Any",
                changeCell(
                  item,
                  `${item.teacher ?? "the open"} grade ${item.grades.join(", ")} class`,
                ),
              ],
            }))}
          />
        </section>
      )}
      {byPeriod.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-semibold">Classes by period</h2>
          <DataTable
            key={id}
            columns={classColumns}
            rows={byPeriod.map((item) => ({
              id: item.planned_id,
              values: [
                item.period,
                item.course_name,
                item.teacher,
                item.room,
                item.seat_limit,
                null,
              ],
              cells: [
                undefined,
                undefined,
                <TeacherName key="teacher" item={item} />,
                formatRoom(item.room),
                item.seat_limit ?? "Any",
                changeCell(item, `${item.course_name}, period ${item.period}`),
              ],
            }))}
          />
        </section>
      )}
    </>
  );
}

async function SchoolStudents({
  school,
  all,
}: {
  school: School;
  all: DistrictSchool[];
}) {
  const id = school.school_id;
  const students = await loadNextStudents(id).catch(failed);
  if (!students) return <LoadError />;
  if (students.length === 0) return <p>No students are enrolled here now.</p>;
  const gradesOf = gradesBySchool(all);
  const names = new Map(all.map((item) => [item.school_id, item.school_name]));
  const rows = students.map((student) => {
    const next = planStep(student, gradesOf);
    return {
      id: student.id,
      name: student.name,
      student_id: student.student_id,
      grade: student.grade,
      step: steps[next.step],
      needs: next.step === "needs",
      nextGrade: next.grade,
      nextSchool: next.school_id && (names.get(next.school_id) ?? null),
    };
  });
  // The ones who need a decision come first.
  rows.sort((a, b) => Number(b.needs) - Number(a.needs));
  const needs = rows.filter((row) => row.needs).length;
  return (
    <>
      <p className="mb-2 max-w-2xl">
        {needs > 0 ? (
          <span className={warnClass}>
            {countStudents(needs)} finishing the last grade here{" "}
            {needs === 1 ? "needs" : "need"} a school for next year.
          </span>
        ) : (
          "Every student has a place for next year."
        )}
      </p>
      <p className={`mb-4 max-w-2xl ${mutedClass}`}>
        Everyone moves up a grade unless you choose something else. To change
        several students at once, filter the list, select them, and choose what
        happens at the bottom.
      </p>
      <StudentList
        key={id}
        schoolId={id}
        students={rows}
        schools={all
          .filter(({ school_id }) => school_id !== id)
          .map(({ school_id, school_name, grades }) => ({
            value: school_id,
            label: `${school_name} (${grades[0]}–${grades.at(-1)})`,
          }))}
      />
    </>
  );
}

/** Placing a school's students in classes, or checking the whole plan. */
async function SchoolPlaces({
  school,
  plan,
  view,
}: {
  school: School;
  plan: DistrictPlan;
  view: "places" | "check";
}) {
  const id = school.school_id;
  const loaded = await loadChecks(plan.district_id).catch(failed);
  const own = loaded?.schools.find(({ school_id }) => school_id === id);
  if (!loaded || !own) return <LoadError />;
  if (view === "places") {
    return (
      <PlaceView
        schoolId={id}
        schoolName={school.school_name}
        classes={own.classes}
        students={own.students}
      />
    );
  }
  return (
    <CheckView
      check={own.check}
      needs={loaded.students
        .filter(
          (student) =>
            student.school_id === id &&
            planStep(student, loaded.gradesOf).step === "needs",
        )
        .map(({ name, grade }) => `${name}, grade ${grade} now`)}
    />
  );
}

async function NextYear({
  searchParams,
}: Pick<PageProps<"/dashboard/schedules/next-year">, "searchParams">) {
  const user = await requireUser();
  if (!canManageSchedule(user)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;

  const requested = await searchParams;
  const loaded = await Promise.all([loadSchools(user), loadPlans(user)]).catch(
    failed,
  );
  if (!loaded) return <LoadError />;
  const [schools, plans] = loaded;
  if (schools.length === 0 || !plans[0]?.school_year) {
    return <p>There are no classes to plan from yet.</p>;
  }
  const canStart = user.scope.type === "all";
  const school = chooseSchool(schools, requested.school);
  const picker = (
    <SchoolPicker action={PATH} schools={schools} school={school} />
  );
  const started = plans.filter((plan) => plan.started_by !== null);
  const notStarted = plans
    .filter((plan) => plan.started_by === null)
    .map((plan) => (
      <NotStarted key={plan.district_id} plan={plan} canStart={canStart} />
    ));
  if (started.length === 0) return notStarted;

  if (!school) {
    return (
      <>
        {notStarted}
        {started.map((plan) => (
          <Overview
            key={plan.district_id}
            plan={plan}
            schools={schools}
            canStart={canStart}
          />
        ))}
      </>
    );
  }

  const districts = await Promise.all(
    started.map(async (plan) => ({
      plan,
      all: await loadDistrictSchools(plan.district_id),
    })),
  ).catch(failed);
  if (!districts) return <LoadError />;
  const id = school.school_id;
  const found = districts.flatMap(({ plan, all }) => {
    const own = all.find(({ school_id }) => school_id === id);
    return own ? [{ plan, all, own }] : [];
  })[0];
  if (!found) {
    return (
      <>
        {picker}
        {notStarted}
      </>
    );
  }
  const { plan, all, own } = found;
  const labels: { label: string; view?: View }[] = [
    { label: "Classes" },
    { label: "Students", view: "students" },
    { label: "Placement", view: "places" },
    { label: "Check", view: "check" },
  ];
  const view = labels.find((item) => item.view === requested.view)?.view;
  const views = labels.map((item) => ({
    label: item.label,
    href: pageHref(id, item.view),
    isCurrent: item.view === view,
  }));
  return (
    <>
      {schools.length > 1 && (
        <p className="mb-4 text-sm">
          <Link href={pageHref()} className={linkClass}>
            ← All schools
          </Link>
        </p>
      )}
      {picker}
      <h2 className="text-xl font-semibold">{school.school_name}</h2>
      <p className={`mt-1 mb-4 ${mutedClass}`}>
        {plan.published_at
          ? `${plan.school_year} is published: teachers and families see changes right away.`
          : `Draft for ${plan.school_year}. Only staff who plan schedules can see it.`}{" "}
        This year doesn&apos;t change.
      </p>
      <nav aria-label="Plan" className="mb-6 flex flex-wrap gap-2">
        {views.map(({ label, href, isCurrent }) => (
          <Link
            key={label}
            href={href}
            aria-current={isCurrent ? "page" : undefined}
            className={`rounded-lg border px-4 py-2 text-sm font-medium ${
              isCurrent
                ? "border-blue-600 bg-blue-600 text-white"
                : "border-zinc-300 hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
            }`}
          >
            {label}
          </Link>
        ))}
      </nav>
      {view === "students" ? (
        <SchoolStudents school={school} all={all} />
      ) : view ? (
        <SchoolPlaces school={school} plan={plan} view={view} />
      ) : (
        <SchoolClasses school={school} own={own} all={all} plan={plan} />
      )}
    </>
  );
}

export default function NextYearPage({
  searchParams,
}: PageProps<"/dashboard/schedules/next-year">) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">
        Plan next year
      </h1>
      <Suspense fallback={<p>Loading…</p>}>
        <NextYear searchParams={searchParams} />
      </Suspense>
    </>
  );
}
