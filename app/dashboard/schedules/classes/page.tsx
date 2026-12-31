import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { canSeeSchedules } from "../../../lib/access";
import { query } from "../../../lib/db";
import { requireUser } from "../../../lib/session";
import { NoAccess, setupMessage } from "../../allowed";
import { boxClass, linkClass, mutedClass } from "../../grades/styles";
import DataList from "../../lists/data-list";
import DataTable from "../../lists/data-table";
import type { Column } from "../../lists/table-state";
import { compareGrades } from "../../student-filters";
import { canManageSchedule } from "../access";
import {
  countByClass,
  loadSchedule,
  loadSchools,
  periodsOf,
  type Schedule,
  THIS_YEAR,
} from "../data";
import {
  addClass,
  addHomeroom,
  addTeacher,
  changeHomeroom,
  removeClass,
} from "../manage-actions";
import { ClassForm, RemoveButton, TeacherForm } from "../manage-forms";
import { failed, formatRoom, LoadError } from "../parts";
import SchoolPicker, { chooseSchool } from "../school-picker";

export const metadata: Metadata = {
  title: "Classes | Portal",
};

/** Names to suggest when adding a class or a teacher. */
async function loadSuggestions(schoolId: string) {
  const [courses, departments] = await Promise.all([
    query<{ name: string }>(
      `SELECT course_name AS name FROM public.classes
       WHERE school_id = $1 AND school_year = ${THIS_YEAR}
         AND period IS NOT NULL
       UNION
       SELECT k.course_name FROM public.courses k
       JOIN public.schools s USING (district_id)
       WHERE s.school_id = $1 AND s.lowest_grade ~ '^(9|1[0-2])$'
       ORDER BY 1`,
      [schoolId],
    ),
    query<{ name: string }>(
      `SELECT DISTINCT department AS name FROM public.teachers
       WHERE school_id = $1 AND department IS NOT NULL ORDER BY 1`,
      [schoolId],
    ),
  ]);
  return {
    courses: courses.rows.map(({ name }) => name),
    departments: departments.rows.map(({ name }) => name),
  };
}

/** Elementary classes: one teacher each, who has the students all day. */
function listHomerooms({ classes, students, teachers }: Schedule) {
  return teachers.flatMap(({ teacher_id, name }) => {
    const subjects = classes.filter(
      (item) => item.teacher_id === teacher_id && item.period === null,
    );
    if (subjects.length === 0) return [];
    const ids = new Set(subjects.map(({ class_id }) => class_id));
    const roster = students.filter(({ class_ids }) =>
      class_ids.some((id) => ids.has(id)),
    );
    const grades = [...new Set(roster.map(({ grade }) => grade))].sort(
      compareGrades,
    );
    return [
      {
        teacher_id,
        name,
        room: subjects[0].room,
        count: roster.length,
        grades,
      },
    ];
  });
}

const homeroomColumns: Column[] = [
  { key: "teacher", label: "Teacher" },
  { key: "grade", label: "Grade", type: "grade" },
  { key: "room", label: "Room" },
  { key: "students", label: "Students", type: "number" },
];

const classColumns: Column[] = [
  { key: "period", label: "Period", type: "number", pick: true },
  { key: "class", label: "Class" },
  { key: "teacher", label: "Teacher" },
  { key: "room", label: "Room" },
  { key: "students", label: "Students", type: "number" },
];

async function Classes({
  searchParams,
}: Pick<PageProps<"/dashboard/schedules/classes">, "searchParams">) {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;

  const requested = await searchParams;
  const schools = await loadSchools(user).catch(failed);
  if (!schools) return <LoadError />;
  if (schools.length === 0) return <p>There are no schools yet.</p>;
  const school = chooseSchool(schools, requested.school);
  const picker = (
    <SchoolPicker
      action="/dashboard/schedules/classes"
      schools={schools}
      school={school}
    />
  );
  if (!school) {
    return (
      <>
        {picker}
        <p>Choose a school to see its classes.</p>
      </>
    );
  }

  const id = school.school_id;
  const canEdit = canManageSchedule(user);
  const [schedule, suggestions] = await Promise.all([
    loadSchedule(id),
    loadSuggestions(id),
  ]).catch((error: Error) => {
    failed(error);
    return [];
  });
  if (!schedule || !suggestions) return <LoadError />;

  const counts = countByClass(schedule);
  const names = new Map(
    schedule.teachers.map(({ teacher_id, name }) => [teacher_id, name]),
  );
  const homerooms = listHomerooms(schedule);
  const homeroomIds = new Set(homerooms.map(({ teacher_id }) => teacher_id));
  const withClasses = new Set(
    schedule.classes.map(({ teacher_id }) => teacher_id),
  );
  const active = schedule.teachers
    .filter(({ is_active }) => is_active)
    .map(({ teacher_id, name }) => ({ value: teacher_id, label: name }));
  const free = active.filter(({ value }) => !withClasses.has(value));
  const classes = schedule.classes.filter(({ period }) => period !== null);

  return (
    <>
      {picker}
      <p className={`mb-6 ${mutedClass}`}>
        {school.school_name} · {schedule.year}
      </p>
      {canEdit && (
        <section className={`mb-6 p-5 ${boxClass}`}>
          {school.has_periods && (
            <>
              <h2 className="mb-3 text-lg font-semibold">Add a class</h2>
              <ClassForm
                key={id}
                save={addClass.bind(null, id)}
                teachers={active.filter(({ value }) => !homeroomIds.has(value))}
                periods={periodsOf(schedule)}
                courses={suggestions.courses}
              />
            </>
          )}
          {school.has_homerooms && (
            <>
              <h2 className="mt-4 mb-1 text-lg font-semibold first:mt-0">
                Add an elementary class
              </h2>
              <p className={`mb-3 ${mutedClass}`}>
                The teacher gets every elementary subject.{" "}
                {free.length === 0 &&
                  "Every teacher here has classes already, so add a teacher first."}
              </p>
              {free.length > 0 && (
                <ClassForm
                  key={id}
                  save={addHomeroom.bind(null, id)}
                  teachers={free}
                />
              )}
            </>
          )}
          <details className="mt-4">
            <summary className={`cursor-pointer text-sm ${linkClass}`}>
              Add a teacher who isn&apos;t in the list
            </summary>
            <div className="mt-3">
              <TeacherForm
                key={id}
                save={addTeacher.bind(null, id)}
                departments={suggestions.departments}
              />
            </div>
          </details>
        </section>
      )}
      {homerooms.length > 0 && (
        <section className="mb-8">
          <h2 className="mb-3 text-xl font-semibold">Elementary classes</h2>
          <DataList
            key={id}
            className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
            itemClassName="px-4 py-3 text-sm"
            columns={homeroomColumns}
            rows={homerooms.map(
              ({ teacher_id, name, room, count, grades }) => ({
                id: teacher_id,
                values: [name, grades.join(", "), room, count],
                item: (
                  <>
                    <p>
                      <span className="font-medium">{name}</span>{" "}
                      <span className={mutedClass}>
                        {[
                          grades.length > 0 &&
                            `${grades.length > 1 ? "Grades" : "Grade"} ${grades.join(", ")}`,
                          formatRoom(room),
                          `${count} ${count === 1 ? "student" : "students"}`,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </p>
                    {canEdit && (
                      <details className="mt-1">
                        <summary
                          className={`w-fit cursor-pointer ${linkClass}`}
                        >
                          Change teacher or room
                          <span className="sr-only"> for {name}</span>
                        </summary>
                        <p className={`my-2 ${mutedClass}`}>
                          A new teacher takes over the students and the
                          gradebook.
                        </p>
                        <ClassForm
                          save={changeHomeroom.bind(null, id, teacher_id, room)}
                          teachers={[
                            { value: teacher_id, label: name },
                            ...free,
                          ]}
                          place={{ teacher_id, room, period: null }}
                        />
                      </details>
                    )}
                  </>
                ),
              }),
            )}
          />
        </section>
      )}
      {classes.length > 0 && (
        <section>
          <h2 className="mb-1 text-xl font-semibold">Classes by period</h2>
          {canEdit && (
            <p className={`mb-3 ${mutedClass}`}>
              Open a class to change its teacher, period or room.
            </p>
          )}
          <DataTable
            key={id}
            columns={classColumns}
            rows={classes.map((item) => {
              const count = counts.get(item.class_id)?.all ?? 0;
              const teacher = names.get(item.teacher_id) ?? null;
              return {
                id: item.class_id,
                values: [
                  item.period,
                  item.course_name,
                  teacher,
                  item.room,
                  count,
                ],
                cells: [
                  item.period,
                  <Link
                    key="class"
                    href={`/dashboard/schedules/${item.class_id}`}
                    className={linkClass}
                  >
                    {item.course_name}
                  </Link>,
                  teacher,
                  item.room,
                  <span key="students">
                    {count}{" "}
                    {canEdit && count === 0 && (
                      <span className="ml-2">
                        <RemoveButton
                          remove={removeClass.bind(null, id, item.class_id)}
                          name={`${item.course_name}, period ${item.period}`}
                        />
                      </span>
                    )}
                  </span>,
                ],
              };
            })}
          />
        </section>
      )}
    </>
  );
}

export default function ClassesPage({
  searchParams,
}: PageProps<"/dashboard/schedules/classes">) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Classes</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Classes searchParams={searchParams} />
      </Suspense>
    </>
  );
}
