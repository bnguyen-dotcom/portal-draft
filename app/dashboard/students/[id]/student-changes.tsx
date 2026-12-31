import { query } from "../../../lib/db";
import { formatScore, type Scale } from "../../grades/rules";
import DataList from "../../lists/data-list";
import Card from "./card";
import { formatGrade } from "./grades";

type Change = {
  key: string;
  kind: "score" | "grade" | "comment";
  title: string;
  course_name: string;
  school_year: string;
  is_current: boolean;
  scale: Scale;
  /** Null once the assignment is deleted. */
  points: number | null;
  old_value: string | null;
  new_value: string | null;
  changed_on: string;
  /** The same day, to sort by. */
  changed_day: string;
};

/** How many changes show before the rest are folded away. */
const SHOWN = 6;

/**
 * The last 30 days of changes, one per score, grade or comment: what it was
 * before then, and what it is now. Leaves out who changed it and why, which
 * are for staff, and comments that were removed.
 */
async function loadChanges(studentId: string) {
  const { rows } = await query<Change>(
    `WITH recent AS (
       SELECT h.class_id, h.assignment_id, h.item,
         max(h.change_id) AS last_change, max(h.changed_at) AS changed_at,
         (array_agg(h.old_value ORDER BY h.change_id))[1] AS old_value,
         (array_agg(h.new_value ORDER BY h.change_id DESC))[1] AS new_value,
         (array_agg(h.title ORDER BY h.change_id DESC))[1] AS title
       FROM (
         SELECT x.change_id, x.changed_at, x.class_id, x.assignment_id,
           x.old_value, x.new_value, x.item AS title,
           -- An assignment can be renamed, so its id is what groups it.
           CASE WHEN x.assignment_id IS NULL THEN x.item END AS item
         FROM public.student_classes g
         JOIN public.grade_changes x USING (class_id, student_uuid)
         WHERE g.student_uuid = $1
           AND x.changed_at >= now() - interval '30 days'
           AND (x.assignment_id IS NOT NULL OR x.item IN ('Fall grade',
             'Spring grade', 'Final grade', 'Fall comment', 'Spring comment'))
       ) h
       GROUP BY h.class_id, h.assignment_id, h.item
     )
     SELECT r.last_change AS key,
       CASE WHEN r.assignment_id IS NOT NULL THEN 'score'
         WHEN r.item LIKE '% comment' THEN 'comment' ELSE 'grade' END AS kind,
       coalesce(a.title, r.title) AS title, c.course_name, c.school_year,
       c.school_year = (SELECT max(school_year) FROM public.classes)
         AS is_current,
       c.grading_scale AS scale, a.points::float8 AS points,
       r.old_value, r.new_value,
       to_char(r.changed_at AT TIME ZONE 'America/Los_Angeles', 'Mon FMDD')
         AS changed_on,
       to_char(r.changed_at AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD')
         AS changed_day
     FROM recent r
     JOIN public.classes c USING (class_id)
     LEFT JOIN public.assignments a ON a.assignment_id = r.assignment_id
     WHERE r.old_value IS DISTINCT FROM r.new_value
       AND NOT (coalesce(r.item, '') LIKE '% comment' AND r.new_value IS NULL)
     ORDER BY r.last_change DESC LIMIT 100`,
    [studentId],
  );
  return rows;
}

function formatValue({ kind, scale, points }: Change, value: string) {
  if (kind === "grade") return formatGrade(Number(value), scale);
  // A deleted assignment's points are gone, so only the score is left.
  if (points === null && scale === "percent" && !Number.isNaN(Number(value))) {
    return value;
  }
  return formatScore(value, scale, points ?? 0);
}

function ChangeList({ changes }: { changes: Change[] }) {
  return (
    <DataList
      limit={SHOWN}
      className="divide-y divide-zinc-100 dark:divide-zinc-900"
      itemClassName="py-2"
      columns={[
        { key: "title", label: "What" },
        { key: "kind", label: "Kind", pick: true },
        { key: "class", label: "Class", pick: true },
        { key: "date", label: "Date", type: "date" },
      ]}
      rows={changes.map((change) => ({
        id: change.key,
        values: [
          change.title,
          { score: "Score", grade: "Grade", comment: "Comment" }[change.kind],
          change.course_name,
          change.changed_day,
        ],
        item: (
          <>
            <div className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 break-words">
                <span className="font-medium">{change.title}</span>
                <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                  {change.course_name}
                  {!change.is_current && ` · ${change.school_year}`} ·{" "}
                  {change.changed_on}
                </span>
              </span>
              <span className="shrink-0 text-right text-sm">
                {change.kind === "comment" ? (
                  change.old_value === null ? (
                    "New"
                  ) : (
                    "Changed"
                  )
                ) : (
                  <>
                    <span
                      className={`font-medium ${change.new_value === "missing" ? "text-red-600 dark:text-red-400" : ""}`}
                    >
                      {change.new_value === null
                        ? "Removed"
                        : formatValue(change, change.new_value)}
                    </span>
                    {change.old_value !== null && (
                      <span className="block text-zinc-600 dark:text-zinc-400">
                        Was {formatValue(change, change.old_value)}
                      </span>
                    )}
                  </>
                )}
              </span>
            </div>
            {change.kind === "comment" && (
              <p className="mt-1 text-sm break-words">{change.new_value}</p>
            )}
          </>
        ),
      }))}
    />
  );
}

/**
 * New and changed scores, grades and comments. Check access before rendering
 * it.
 */
export default async function StudentChanges({
  studentId,
}: {
  studentId: string;
}) {
  const changes = await loadChanges(studentId).catch((error: Error) => {
    console.error("Loading recent changes failed:", error.message);
    return null;
  });
  return (
    <Card title="Recent changes">
      {!changes ? (
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load recent changes. Please try again later.
        </p>
      ) : changes.length === 0 ? (
        <p>No new scores, grades or comments in the last 30 days.</p>
      ) : (
        <>
          <p className="mb-2 text-sm text-zinc-600 dark:text-zinc-400">
            Scores, grades and comments from the last 30 days, newest first.
          </p>
          <ChangeList changes={changes} />
        </>
      )}
    </Card>
  );
}
