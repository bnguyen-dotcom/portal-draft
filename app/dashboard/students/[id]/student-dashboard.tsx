import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import { earlierFall } from "../../grades/data";
import {
  calculateGrade,
  type Scale,
  type Score,
  type Term,
  termLabels,
} from "../../grades/rules";
import Card from "./card";
import { formatGrade } from "./grades";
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
         coalesce(s.status, s.score::float8::text, '') AS score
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

function TodoList({ items, day }: { items: Work[]; day: string }) {
  return (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
      {items.map((item) => (
        <li
          key={item.assignment_id}
          className="flex items-baseline justify-between gap-4 py-2"
        >
          <span className="min-w-0 break-words">
            <span className="font-medium">{item.title}</span>
            <span className="block text-sm text-zinc-600 dark:text-zinc-400">
              {item.course_name}
            </span>
          </span>
          <span className="shrink-0 text-right text-sm">
            {item.score === "missing" ? (
              <>
                <span className="font-medium text-red-600 dark:text-red-400">
                  Missing
                </span>
                <span className="block text-zinc-600 dark:text-zinc-400">
                  Was due {formatDay(item.due_on)}
                </span>
              </>
            ) : item.due_on === day ? (
              <span className="font-medium">Due today</span>
            ) : (
              `Due ${formatDay(item.due_on)}`
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * What a student needs to do and how each class is going. Check access before
 * rendering it.
 */
export default async function StudentDashboard({
  studentId,
}: {
  studentId: string;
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
  const upcoming = work.filter(
    (item) => item.score === "" && item.due_on >= day,
  );
  const todo = [...missing, ...upcoming];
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
          · {upcoming.length} coming up
        </p>
        {todo.length === 0 ? (
          <p>Nothing to do right now.</p>
        ) : (
          <TodoList items={todo.slice(0, SHOWN)} day={day} />
        )}
        {todo.length > SHOWN && (
          <details className="mt-2">
            <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
              Show {todo.length - SHOWN} more
            </summary>
            <TodoList items={todo.slice(SHOWN)} day={day} />
          </details>
        )}
      </Card>

      <Card title={`${label} classes`}>
        <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">
          &ldquo;From scores&rdquo; is worked out from the scores so far, and
          isn&apos;t final. The {label.toLowerCase()} grade is the one the
          teacher gives.
        </p>
        <div className="relative overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-zinc-200 dark:border-zinc-800">
              <tr>
                {["Class", "From scores", `${label} grade`, "Missing"].map(
                  (heading) => (
                    <th
                      key={heading}
                      scope="col"
                      className="py-2 pr-4 font-semibold whitespace-nowrap"
                    >
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
              {classes.map((item) => {
                const own = thisTerm.filter(
                  ({ class_id }) => class_id === item.class_id,
                );
                const count = own.filter(
                  ({ score }) => score === "missing",
                ).length;
                return (
                  <tr key={item.class_id}>
                    <td className="py-2 pr-4">
                      <span className="block font-medium">
                        {item.course_name}
                      </span>
                      <span className="text-zinc-600 dark:text-zinc-400">
                        {item.teacher}
                      </span>
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {formatGrade(calculateGrade(item.scale, own), item.scale)}
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {formatGrade(
                        term === "fall" ? item.fall_grade : item.spring_grade,
                        item.scale,
                      )}
                    </td>
                    <td
                      className={`py-2 pr-4 ${count > 0 ? "font-medium text-red-600 dark:text-red-400" : ""}`}
                    >
                      {count}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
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
