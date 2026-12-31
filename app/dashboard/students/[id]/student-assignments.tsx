import Link from "next/link";
import { query } from "../../../lib/db";
import { isLate } from "../../assignments/data";
import type { HandIn } from "../../assignments/rules";
import {
  formatScore,
  scoreNumber,
  scoreStatus,
  type Scale,
  type Score,
  type Term,
  termLabels,
} from "../../grades/rules";
import DataList from "../../lists/data-list";
import { linkClass } from "../../grades/styles";
import Card from "./card";
import { tabPath } from "./tab-paths";

type Work = {
  assignment_id: string;
  class_id: string;
  course_name: string;
  grading_scale: Scale;
  term: Term;
  title: string;
  points: number;
  due_on: string;
  score: Score;
  hand_in: HandIn;
  /** Null until they hand it in. */
  is_late: boolean | null;
  has_materials: boolean;
  /** The day they left the class, if they have. */
  left_on: string | null;
};

/** Whether it's handed in, or nothing if that isn't done here. */
const workLabel = ({ hand_in, is_late }: Work) =>
  is_late !== null
    ? is_late
      ? "Handed in late"
      : "Handed in"
    : hand_in === "none"
      ? null
      : "Not handed in";

/** This year's assignments by class. Check access before rendering it. */
export default async function StudentAssignments({
  studentId,
}: {
  studentId: string;
}) {
  const data = await query<Work>(
    `SELECT a.assignment_id, c.class_id, c.course_name, c.grading_scale, a.term,
       a.title, a.points::float8 AS points, a.due_on,
       coalesce(s.status, s.score::float8::text, '') AS score,
       g.left_on, a.hand_in, ${isLate} AS is_late,
       (a.instructions <> '' OR a.links <> '[]' OR EXISTS (
         SELECT 1 FROM public.assignment_files f
         WHERE f.assignment_id = a.assignment_id AND f.student_uuid IS NULL
       )) AS has_materials
     FROM public.student_classes g
     JOIN public.classes c USING (class_id)
     JOIN public.assignments a USING (class_id)
     LEFT JOIN public.assignment_scores s
       ON s.assignment_id = a.assignment_id AND s.student_uuid = g.student_uuid
     LEFT JOIN public.assignment_submissions b
       ON b.assignment_id = a.assignment_id AND b.student_uuid = g.student_uuid
     WHERE g.student_uuid = $1
       -- From a class they've left, only the work that was graded or handed in.
       AND (g.left_on IS NULL OR s.assignment_id IS NOT NULL
         OR b.assignment_id IS NOT NULL)
       AND c.school_year = (SELECT max(school_year) FROM public.classes)
     ORDER BY g.left_on DESC NULLS FIRST, c.period, c.class_id, a.due_on DESC, a.assignment_id DESC`,
    [studentId],
  ).catch((error: Error) => {
    console.error("Loading assignments failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <Card title="Assignments">
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load assignments. Please try again later.
        </p>
      </Card>
    );
  }

  const classes = Map.groupBy(data.rows, (work) => work.class_id);
  return (
    <Card title="Assignments">
      {classes.size === 0 && <p>No assignments yet this year.</p>}
      <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
        {[...classes].map(([id, work]) => {
          const missing = work.filter(({ score }) => score === "missing");
          return (
            <details key={id} className="py-3">
              <summary className="cursor-pointer rounded focus-visible:outline-2 focus-visible:outline-blue-600">
                <span className="font-medium">{work[0].course_name}</span>{" "}
                <span className="text-sm text-zinc-600 dark:text-zinc-400">
                  {work[0].left_on && `until ${work[0].left_on} · `}
                  {work.length}{" "}
                  {work.length === 1 ? "assignment" : "assignments"}
                </span>
                {missing.length > 0 && (
                  <span className="text-sm font-medium text-red-600 dark:text-red-400">
                    {" "}
                    · {missing.length} missing
                  </span>
                )}
              </summary>
              <div className="mt-3">
                <DataList
                  className="divide-y divide-zinc-100 text-sm dark:divide-zinc-900"
                  itemClassName="flex justify-between gap-4 py-2"
                  columns={[
                    { key: "title", label: "Assignment" },
                    { key: "term", label: "Term", pick: true },
                    { key: "due", label: "Due", type: "date" },
                    { key: "score", label: "Score", type: "number" },
                    { key: "status", label: "Status", pick: true },
                    { key: "work", label: "Handed in", pick: true },
                  ]}
                  rows={work.map((item) => ({
                    id: item.assignment_id,
                    values: [
                      item.title,
                      termLabels[item.term],
                      item.due_on,
                      scoreNumber(item.score),
                      scoreStatus(item.score),
                      workLabel(item),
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
                          <span className="block text-zinc-600 dark:text-zinc-400">
                            {termLabels[item.term]} · Due {item.due_on}
                            {item.is_late !== null && ` · ${workLabel(item)}`}
                            {item.has_materials && " · Has links or files"}
                          </span>
                        </span>
                        <span
                          className={`shrink-0 ${item.score === "missing" ? "font-medium text-red-600 dark:text-red-400" : ""}`}
                        >
                          {formatScore(
                            item.score,
                            item.grading_scale,
                            item.points,
                          )}
                        </span>
                      </>
                    ),
                  }))}
                />
              </div>
            </details>
          );
        })}
      </div>
    </Card>
  );
}
