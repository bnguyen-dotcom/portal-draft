import Link from "next/link";
import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import type { HandIn } from "../../assignments/rules";
import ShowDay from "../../calendar/show-day";
import { earlierFall } from "../../grades/data";
import {
  calculateGrade,
  type Scale,
  type Score,
  type Term,
  termLabels,
} from "../../grades/rules";
import DataList from "../../lists/data-list";
import DataTable from "../../lists/data-table";
import { linkClass } from "../../grades/styles";
import Card from "./card";
import { formatGrade } from "./grades";
import { tabPath } from "./tab-paths";
import WhatIf from "./what-if";

type ClassRow = {
  class_id: string;
  course_name: string;
  teacher: string;
  scale: Scale;
  fall_grade: number | null;
  spring_grade: number | null;
  /** Null until an admin sets this year's grading periods. */
  spring_starts: string | null;
};

type Work = {
  assignment_id: string;
  class_id: string;
  course_name: string;
  term: Term;
  title: string;
  points: number;
  due_on: string;
  score: Score;
  hand_in: HandIn;
  is_handed_in: boolean;
};

/** Fall until spring starts. `classes` can't be empty. */
const currentTerm = ([{ spring_starts }]: ClassRow[], day: string): Term =>
  spring_starts && day >= spring_starts ? "spring" : "fall";

/** How many to-do items show before the rest are folded away. */
const SHOWN = 8;

async function loadDashboard(studentId: string) {
  const [classes, work] = await Promise.all([
    query<ClassRow>(
      `SELECT c.class_id, c.course_name,
         t.first_name || ' ' || t.last_name AS teacher, c.grading_scale AS scale,
         coalesce(g.fall_grade, ${earlierFall}) AS fall_grade,
         g.spring_grade, (
           SELECT p.from_day FROM public.grading_periods p
           WHERE p.district_id = sc.district_id AND p.term = 'spring'
             AND p.school_year = c.school_year
         ) AS spring_starts
       FROM public.student_classes g
       JOIN public.classes c USING (class_id)
       JOIN public.teachers t USING (teacher_id)
       JOIN public.schools sc ON sc.school_id = c.school_id
       WHERE g.student_uuid = $1 AND g.left_on IS NULL
         AND c.school_year = (SELECT max(school_year) FROM public.classes)
       ORDER BY c.period, c.class_id`,
      [studentId],
    ),
    query<Work>(
      `SELECT a.assignment_id, a.class_id, c.course_name, a.term, a.title,
         a.points::float8 AS points, a.due_on,
         coalesce(s.status, s.score::float8::text, '') AS score,
         a.hand_in, EXISTS (
           SELECT 1 FROM public.assignment_submissions b
           WHERE b.assignment_id = a.assignment_id
             AND b.student_uuid = g.student_uuid) AS is_handed_in
       FROM public.student_classes g
       JOIN public.classes c USING (class_id)
       JOIN public.assignments a USING (class_id)
       LEFT JOIN public.assignment_scores s
         ON s.assignment_id = a.assignment_id
         AND s.student_uuid = g.student_uuid
       WHERE g.student_uuid = $1 AND g.left_on IS NULL
         AND c.school_year = (SELECT max(school_year) FROM public.classes)
       ORDER BY a.due_on, c.period, a.assignment_id`,
      [studentId],
    ),
  ]);
  return { classes: classes.rows, work: work.rows };
}

const formatDay = (day: string) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(day));

/** What to call an assignment that's still on the list. */
function statusOf({ score, is_handed_in, due_on }: Work, day: string) {
  if (is_handed_in) return "Handed in";
  if (score === "missing") return "Missing";
  return due_on < day ? "Past due" : "Coming up";
}

function TodoList({
  items,
  day,
  studentId,
  hasCalendar,
}: {
  items: Work[];
  day: string;
  studentId: string;
  hasCalendar: boolean;
}) {
  return (
    <DataList
      limit={SHOWN}
      className="divide-y divide-zinc-100 dark:divide-zinc-900"
      itemClassName="flex items-baseline justify-between gap-4 py-2"
      columns={[
        { key: "title", label: "Assignment" },
        { key: "class", label: "Class", pick: true },
        { key: "due", label: "Due", type: "date" },
        { key: "status", label: "Status", pick: true },
      ]}
      rows={items.map((item) => ({
        id: item.assignment_id,
        values: [
          item.title,
          item.course_name,
          item.due_on,
          statusOf(item, day),
        ],
        item: (
          <>
            <span className="min-w-0 break-words">
              <Link
                href={`${tabPath(studentId, "classes")}/${item.assignment_id}`}
                className={linkClass}
              >
                {item.title}
              </Link>
              <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                {item.course_name}
              </span>
            </span>
            <span className="shrink-0 text-right text-sm">
              {item.score === "missing" || item.due_on < day ? (
                <>
                  {item.is_handed_in ? (
                    <span className="font-medium">
                      Handed in, not graded yet
                    </span>
                  ) : (
                    <span className="font-medium text-red-600 dark:text-red-400">
                      {statusOf(item, day)}
                    </span>
                  )}
                  <span className="block text-zinc-600 dark:text-zinc-400">
                    Was due {formatDay(item.due_on)}
                  </span>
                </>
              ) : item.due_on === day ? (
                <span className="font-medium">Due today</span>
              ) : (
                `Due ${formatDay(item.due_on)}`
              )}
              {hasCalendar && (
                <span className="block">
                  <ShowDay day={item.due_on} title={item.title} />
                </span>
              )}
            </span>
          </>
        ),
      }))}
    />
  );
}

/**
 * What a student needs to do and how each class is going. Check access before
 * rendering it.
 */
export default async function StudentDashboard({
  studentId,
  hasCalendar = false,
}: {
  studentId: string;
  /** Whether there's a calendar on the page to point to. */
  hasCalendar?: boolean;
}) {
  const data = await loadDashboard(studentId).catch((error: Error) => {
    console.error("Loading a student dashboard failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <Card title="To do">
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load this. Please try again later.
        </p>
      </Card>
    );
  }
  const { classes, work } = data;
  if (classes.length === 0) return null;

  const day = today();
  const term = currentTerm(classes, day);
  const thisTerm = work.filter((item) => item.term === term);
  const missing = thisTerm.filter((item) => item.score === "missing");
  // Next term's work is listed too, once a teacher has added it.
  const ungraded = work.filter((item) => item.score === "");
  const upcoming = ungraded.filter(
    (item) => item.due_on >= day && !item.is_handed_in,
  );
  const overdue = thisTerm.filter(
    (item) =>
      item.score === "" &&
      item.due_on < day &&
      item.hand_in !== "none" &&
      !item.is_handed_in,
  );
  const handedIn = ungraded.filter((item) => item.is_handed_in);
  const todo = [...missing, ...overdue, ...upcoming];
  const label = termLabels[term];

  return (
    <>
      <Card title="To do">
        <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
          <span
            className={
              missing.length > 0
                ? "font-medium text-red-600 dark:text-red-400"
                : ""
            }
          >
            {missing.length} missing
          </span>{" "}
          {overdue.length > 0 && `· ${overdue.length} past due `}·{" "}
          {upcoming.length} coming up
          {handedIn.length > 0 &&
            ` · ${handedIn.length} handed in, not graded yet`}
        </p>
        {todo.length === 0 ? (
          <p>Nothing to do right now.</p>
        ) : (
          <TodoList
            items={todo}
            day={day}
            studentId={studentId}
            hasCalendar={hasCalendar}
          />
        )}
      </Card>

      <Card title={`${label} classes`}>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          &ldquo;From scores&rdquo; is worked out from the scores so far, and
          isn&apos;t final. The {label.toLowerCase()} grade is the one the
          teacher gives.
        </p>
        <DataTable
          inCard
          columns={[
            { key: "class", label: "Class" },
            { key: "calculated", label: "From scores", type: "number" },
            { key: "grade", label: `${label} grade`, type: "number" },
            { key: "missing", label: "Missing", type: "number" },
          ]}
          rows={classes.map((item) => {
            const own = thisTerm.filter(
              ({ class_id }) => class_id === item.class_id,
            );
            const count = own.filter(({ score }) => score === "missing").length;
            const calculated = calculateGrade(item.scale, own);
            const grade = term === "fall" ? item.fall_grade : item.spring_grade;
            return {
              id: item.class_id,
              values: [
                `${item.course_name} ${item.teacher}`,
                calculated,
                grade,
                count,
              ],
              cells: [
                <div key="class">
                  <span className="block font-medium">{item.course_name}</span>
                  <span className="text-zinc-600 dark:text-zinc-400">
                    {item.teacher}
                  </span>
                </div>,
                formatGrade(calculated, item.scale),
                formatGrade(grade, item.scale),
                <span
                  key="missing"
                  className={
                    count > 0
                      ? "font-medium text-red-600 dark:text-red-400"
                      : ""
                  }
                >
                  {count}
                </span>,
              ],
            };
          })}
        />
      </Card>
    </>
  );
}

/** The "What if" calculator. Check access before rendering it. */
export async function StudentWhatIf({ studentId }: { studentId: string }) {
  const data = await loadDashboard(studentId).catch((error: Error) => {
    console.error("Loading the What if calculator failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <Card title="What if?">
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load this. Please try again later.
        </p>
      </Card>
    );
  }
  const { classes, work } = data;
  const whatIf = (["fall", "spring"] as const).flatMap((value) =>
    classes.flatMap(({ class_id, course_name, scale }) => {
      const own = work
        .filter((item) => item.class_id === class_id && item.term === value)
        .map(({ assignment_id, title, points, score }) => ({
          assignment_id,
          title,
          points,
          score,
        }));
      return own.length > 0
        ? [{ class_id, course_name, scale, term: value, work: own }]
        : [];
    }),
  );
  if (whatIf.length === 0) return null;
  return (
    <Card title="What if?">
      <WhatIf classes={whatIf} term={currentTerm(classes, today())} />
    </Card>
  );
}
