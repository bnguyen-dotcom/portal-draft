import type { Metadata } from "next";
import Form from "next/form";
import Link from "next/link";
import { Suspense } from "react";
import { visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { can, requireUser, type User } from "../../lib/session";
import { NoAccess, setupMessage } from "../allowed";
import { TeacherNextYear } from "../schedules/next-year/published";
import DataList from "../lists/data-list";
import type { Column } from "../lists/table-state";
import { type ClassRow, loadClasses } from "./data";
import { failed, LoadError } from "./parts";
import {
  boxClass,
  inputClass,
  linkClass,
  mutedClass,
  secondaryClass,
} from "./styles";

export const metadata: Metadata = {
  title: "Grades | Portal",
};

async function loadSchools(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<{ school_id: string; school_name: string }>(
    `SELECT school_id, school_name FROM public.schools s
     WHERE ${visibleSchools(user, "s.school_id", params)}
     ORDER BY school_name`,
    params,
  );
  return rows;
}

const classColumns = (showTeacher: boolean): Column[] => [
  { key: "class", label: "Class" },
  { key: "period", label: "Period", type: "number", pick: true },
  showTeacher
    ? { key: "teacher", label: "Teacher" }
    : { key: "school", label: "School", pick: true },
  { key: "students", label: "Students", type: "number" },
  { key: "assignments", label: "Assignments", type: "number" },
];

function ClassList({
  classes,
  showTeacher,
}: {
  classes: ClassRow[];
  showTeacher: boolean;
}) {
  if (classes.length === 0) return <p>No classes this year.</p>;
  return (
    <DataList
      className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
      itemClassName="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-3"
      columns={classColumns(showTeacher)}
      rows={classes.map((item) => ({
        id: item.class_id,
        values: [
          item.course_name,
          item.period,
          showTeacher ? item.teacher : item.school_name,
          item.students,
          item.assignments,
        ],
        item: (
          <>
            <span className="min-w-0">
              <Link
                href={`/dashboard/grades/${item.class_id}`}
                className={linkClass}
              >
                {item.course_name}
              </Link>
              <span className={`block ${mutedClass}`}>
                {[
                  item.period !== null && `Period ${item.period}`,
                  showTeacher ? item.teacher : item.school_name,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </span>
            <span className={mutedClass}>
              {item.students} {item.students === 1 ? "student" : "students"} ·{" "}
              {item.assignments}{" "}
              {item.assignments === 1 ? "assignment" : "assignments"}
            </span>
          </>
        ),
      }))}
    />
  );
}

async function Classes({
  searchParams,
}: Pick<PageProps<"/dashboard/grades">, "searchParams">) {
  const user = await requireUser();
  if (!can(user, "grades") || isFamily(user.group)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;

  if (user.scope.type === "classes") {
    const classes = await loadClasses(user, null).catch(failed);
    return classes ? (
      <>
        <ClassList classes={classes} showTeacher={false} />
        <TeacherNextYear user={user} />
      </>
    ) : (
      <LoadError />
    );
  }

  const { school: requested } = await searchParams;
  const schools = await loadSchools(user).catch(failed);
  if (!schools) return <LoadError />;
  const school =
    schools.find((item) => item.school_id === requested) ??
    (schools.length === 1 ? schools[0] : undefined);
  const classes =
    school && (await loadClasses(user, school.school_id).catch(failed));
  return (
    <>
      {user.group === "admin" && (
        <p className="mb-6">
          <Link href="/dashboard/grades/periods" className={linkClass}>
            Grading periods
          </Link>{" "}
          <span className={mutedClass}>
            Choose when teachers can enter grades
          </span>
        </p>
      )}
      {schools.length > 1 && (
        <Form
          key={school?.school_id}
          action="/dashboard/grades"
          className="mb-6 flex flex-wrap items-end gap-3"
        >
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            School
            <select
              name="school"
              required
              defaultValue={school?.school_id ?? ""}
              className={inputClass}
            >
              <option value="">Choose a school</option>
              {schools.map((item) => (
                <option key={item.school_id} value={item.school_id}>
                  {item.school_name}
                </option>
              ))}
            </select>
          </label>
          <button type="submit" className={secondaryClass}>
            Show classes
          </button>
        </Form>
      )}
      {!school ? (
        <p>Choose a school to see its classes.</p>
      ) : classes ? (
        <ClassList key={school.school_id} classes={classes} showTeacher />
      ) : (
        <LoadError />
      )}
    </>
  );
}

export default function GradesPage({
  searchParams,
}: PageProps<"/dashboard/grades">) {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">Grades</h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Classes searchParams={searchParams} />
      </Suspense>
    </>
  );
}
