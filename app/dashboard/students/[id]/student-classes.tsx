import Link from "next/link";
import type { ReactNode } from "react";
import { canSeeSchedules, visibleClasses } from "../../../lib/access";
import { query } from "../../../lib/db";
import { can, type User } from "../../../lib/session";
import { studentScheduleHref } from "../../schedules/data";
import Card from "./card";
import { formatGrade, summarizeCredits, type GradedClass } from "./grades";

type StudentClass = GradedClass & {
  class_id: string;
  school_year: string;
  course_name: string;
  period: number | null;
  room: string | null;
  teacher: string;
  fall_grade: number | null;
  spring_grade: number | null;
  fall_comment: string | null;
  spring_comment: string | null;
  /** The day they left the class, if they have. */
  left_on: string | null;
  /** Whether this person can open the class's gradebook. */
  can_open: boolean;
};

type Year = {
  school_year: string;
  grade_level: string;
  school_name: string;
  is_current: boolean;
};

async function loadClasses(studentId: string, user: User) {
  const params: unknown[] = [studentId];
  const canOpen = visibleClasses(user, "c", params);
  const [years, classes] = await Promise.all([
    query<Year>(
      `SELECT e.school_year, e.grade_level, sc.school_name,
         e.exit_date IS NULL AS is_current
       FROM public.enrollments e JOIN public.schools sc USING (school_id)
       WHERE e.student_uuid = $1
       ORDER BY e.entry_date DESC, e.enrollment_id`,
      [studentId],
    ),
    query<StudentClass>(
      `SELECT c.class_id, c.school_year, c.course_name, c.period, c.room,
         c.grading_scale, c.credits, t.first_name || ' ' || t.last_name AS teacher,
         g.fall_grade, g.spring_grade, g.final_grade, g.left_on,
         ${canOpen} AS can_open,
         mf.comment AS fall_comment, ms.comment AS spring_comment
       FROM public.student_classes g
       JOIN public.classes c USING (class_id)
       JOIN public.teachers t USING (teacher_id)
       LEFT JOIN public.grade_comments mf ON mf.class_id = g.class_id
         AND mf.student_uuid = g.student_uuid AND mf.term = 'fall'
       LEFT JOIN public.grade_comments ms ON ms.class_id = g.class_id
         AND ms.student_uuid = g.student_uuid AND ms.term = 'spring'
       WHERE g.student_uuid = $1
         -- A class they left only matters if they were graded there.
         AND (g.left_on IS NULL OR coalesce(g.fall_grade, g.spring_grade,
           g.final_grade) IS NOT NULL OR mf.comment IS NOT NULL
           OR ms.comment IS NOT NULL)
       ORDER BY g.left_on DESC NULLS FIRST, c.period, c.class_id`,
      params,
    ),
  ]);
  return { years: years.rows, classes: classes.rows };
}

const formatLevel = (level: string) =>
  level === "K" ? "Kindergarten" : `Grade ${level}`;

function Table({ headings, rows }: { headings: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            {headings.map((heading) => (
              <th
                key={heading}
                scope="col"
                className="py-2 pr-4 font-semibold whitespace-nowrap"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {rows.map((cells, row) => (
            <tr key={row}>
              {cells.map((cell, column) => (
                <td key={column} className="py-2 pr-4 whitespace-nowrap">
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Schedule({ classes }: { classes: StudentClass[] }) {
  // Elementary classes have no periods: one teacher and room for every subject.
  if (classes.every((item) => item.period === null)) {
    const [{ teacher, room }] = classes;
    return (
      <>
        <p className="mb-3">
          Teacher: <span className="font-medium">{teacher}</span>
          {room && ` · Room ${room}`} · All day
        </p>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Subjects: {classes.map((item) => item.course_name).join(", ")}
        </p>
      </>
    );
  }
  return (
    <Table
      headings={["Period", "Class", "Teacher", "Room"]}
      rows={classes.map((item) => [
        item.period ?? "—",
        item.course_name,
        item.teacher,
        item.room ?? "—",
      ])}
    />
  );
}

const DownloadLink = ({
  href,
  children,
}: {
  href: string;
  children: ReactNode;
}) => (
  // Not a <Link>, because it's a file rather than a page.
  <a
    href={href}
    className="mt-4 inline-flex h-10 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900"
  >
    {children}
  </a>
);

function Comments({ classes }: { classes: StudentClass[] }) {
  const comments = classes.flatMap((item) =>
    ([
      ["Fall", item.fall_comment],
      ["Spring", item.spring_comment],
    ] as const).flatMap(([term, comment]) =>
      comment ? [{ ...item, term, comment }] : [],
    ),
  );
  if (comments.length === 0) return null;
  return (
    <>
      <h3 className="mt-6 mb-2 font-semibold">Teacher comments</h3>
      <ul className="flex flex-col gap-3 text-sm">
        {comments.map(({ class_id, course_name, teacher, term, comment }) => (
          <li key={`${class_id} ${term}`} className="break-words">
            <span className="block text-zinc-600 dark:text-zinc-400">
              {course_name} · {term} · {teacher}
            </span>
            {comment}
          </li>
        ))}
      </ul>
    </>
  );
}

function Credits({ label, classes }: { label: string; classes: GradedClass[] }) {
  const summary = summarizeCredits(classes);
  if (!summary) return null;
  return (
    <p className="mb-3 text-sm">
      {label}: <span className="font-semibold">{summary.gpa} GPA</span> ·{" "}
      {summary.credits} credits earned
    </p>
  );
}

type Props = { studentId: string; user: User };

/** Loads a student's classes and picks out this year's, or returns null. */
async function loadCurrent({ studentId, user }: Props) {
  const data = await loadClasses(studentId, user).catch((error: Error) => {
    console.error("Loading classes failed:", error.message);
    return null;
  });
  if (!data) return null;
  const current = data.years.find((year) => year.is_current);
  return {
    ...data,
    current,
    pastYears: data.years.filter(
      (year) => year.school_year !== current?.school_year,
    ),
    currentClasses: data.classes.filter(
      (item) => item.school_year === current?.school_year,
    ),
  };
}

const LoadError = ({ title }: { title: string }) => (
  <Card title={title}>
    <p role="alert" className="text-red-600 dark:text-red-400">
      Couldn&apos;t load this. Please try again later.
    </p>
  </Card>
);

/** One past year, folded until it's opened. */
function PastYear({ year, children }: { year: Year; children: ReactNode }) {
  return (
    <details className="py-3">
      <summary className="cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-blue-600">
        <span className="font-medium">{formatLevel(year.grade_level)}</span>{" "}
        <span className="text-sm text-zinc-600 dark:text-zinc-400">
          {year.school_year} · {year.school_name}
        </span>
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}

/**
 * This year's schedule, then `children`, then past schedules. Check the
 * session before rendering it.
 */
export async function StudentSchedule({
  children,
  ...props
}: Props & { children?: ReactNode }) {
  const data = await loadCurrent(props);
  if (!data) return <LoadError title="Class schedule" />;
  const { current, pastYears } = data;
  const currentClasses = data.currentClasses.filter((item) => !item.left_on);
  const canChange =
    can(props.user, "assign_classes") && canSeeSchedules(props.user);
  return (
    <>
      <Card title="Class schedule">
        {current && (
          <p className="mb-4 text-sm text-zinc-600 dark:text-zinc-400">
            {current.school_year} · {formatLevel(current.grade_level)} ·{" "}
            {current.school_name}
          </p>
        )}
        {currentClasses.length > 0 ? (
          <Schedule classes={currentClasses} />
        ) : (
          <p>{current ? "No classes yet." : "Not currently enrolled."}</p>
        )}
        {canChange && current && (
          <p className="mt-4 text-sm">
            <Link
              href={studentScheduleHref(props.studentId)}
              className="font-medium text-blue-600 hover:underline dark:text-blue-400"
            >
              Change schedule
            </Link>
          </p>
        )}
      </Card>

      {children}

      <Card title="Past schedules">
        {pastYears.length === 0 && <p>No earlier school years.</p>}
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {pastYears.map((year) => {
            const classes = data.classes.filter(
              (item) => item.school_year === year.school_year && !item.left_on,
            );
            return (
              <PastYear
                key={`${year.school_year} ${year.school_name}`}
                year={year}
              >
                {classes.length > 0 ? (
                  <Schedule classes={classes} />
                ) : (
                  <p className="text-sm">No classes recorded.</p>
                )}
              </PastYear>
            );
          })}
        </div>
      </Card>
    </>
  );
}

/**
 * Official grades, then `children`, then past years. Check the session before
 * rendering it.
 */
export async function StudentGrades({
  studentId,
  user,
  children,
}: Props & { children?: ReactNode }) {
  const className = (item: StudentClass) => (
    <>
      {classLink(item)}
      {item.left_on && (
        <span className="block text-zinc-600 dark:text-zinc-400">
          Until {item.left_on}
        </span>
      )}
    </>
  );
  const classLink = (item: StudentClass) =>
    item.can_open ? (
      <Link
        href={`/dashboard/grades/${item.class_id}/students/${studentId}`}
        className="font-medium text-blue-600 hover:underline dark:text-blue-400"
      >
        {item.course_name}
      </Link>
    ) : (
      item.course_name
    );
  const reportCard = (year: string) =>
    `/dashboard/students/${studentId}/report-card?year=${year}`;
  const data = await loadCurrent({ studentId, user });
  if (!data) return <LoadError title="Grades" />;

  const { pastYears, classes, current, currentClasses } = data;

  return (
    <>
      <Card title="Grades">
        <Credits label="High school so far" classes={classes} />
        {currentClasses.length > 0 ? (
          <Table
            headings={["Class", "Teacher", "Fall", "Spring", "Final"]}
            rows={currentClasses.map((item) => [
              className(item),
              item.teacher,
              formatGrade(item.fall_grade, item.grading_scale),
              formatGrade(item.spring_grade, item.grading_scale),
              formatGrade(item.final_grade, item.grading_scale),
            ])}
          />
        ) : (
          <p>No grades for this school year.</p>
        )}
        <Comments classes={currentClasses} />
        <div className="flex flex-wrap gap-3">
          {can(user, "report_cards") && currentClasses.length > 0 && (
            <DownloadLink href={reportCard(current!.school_year)}>
              Download report card
            </DownloadLink>
          )}
          {can(user, "transcripts") && classes.some((item) => item.credits) && (
            <DownloadLink href={`/dashboard/students/${studentId}/transcript`}>
              Download unofficial transcript
            </DownloadLink>
          )}
        </div>
      </Card>

      {children}

      <Card title="Past years">
        {pastYears.length === 0 && <p>No earlier school years.</p>}
        <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {pastYears.map((year) => {
            const yearClasses = classes.filter(
              (item) => item.school_year === year.school_year,
            );
            return (
              <PastYear
                key={`${year.school_year} ${year.school_name}`}
                year={year}
              >
                <Credits label="This year" classes={yearClasses} />
                {yearClasses.length > 0 ? (
                  <Table
                    headings={["Class", "Teacher", "Fall", "Spring", "Final"]}
                    rows={yearClasses.map((item) => [
                      className(item),
                      item.teacher,
                      formatGrade(item.fall_grade, item.grading_scale),
                      formatGrade(item.spring_grade, item.grading_scale),
                      formatGrade(item.final_grade, item.grading_scale),
                    ])}
                  />
                ) : (
                  <p className="text-sm">No grades recorded.</p>
                )}
                <Comments classes={yearClasses} />
                {can(user, "report_cards") && yearClasses.length > 0 && (
                  <DownloadLink href={reportCard(year.school_year)}>
                    Download {year.school_year} report card
                  </DownloadLink>
                )}
              </PastYear>
            );
          })}
        </div>
      </Card>
    </>
  );
}
