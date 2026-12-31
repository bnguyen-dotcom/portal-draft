import Link from "next/link";
import { query } from "../../lib/db";
import type { User } from "../../lib/session";
import { boxClass, linkClass, mutedClass } from "../grades/styles";
import DataList from "../lists/data-list";
import { studentPath } from "../students/[id]/student-tabs";
import { failed } from "./parts";

type Move = {
  move_id: string;
  student_uuid: string;
  student: string;
  from_teacher: string | null;
  to_teacher: string | null;
  /** Null for elementary students, who change every subject at once. */
  from_class: string | null;
  to_class: string | null;
  period: number | null;
  moved_on: string;
  reason: string | null;
  moved_by: string;
};

async function loadMoves(column: "school_id" | "student_uuid", id: string) {
  const { rows } = await query<Move>(
    `SELECT m.move_id, m.student_uuid,
       s.last_name || ', ' || s.first_name AS student,
       f.last_name || ', ' || f.first_name AS from_teacher,
       t.last_name || ', ' || t.first_name AS to_teacher,
       fc.course_name AS from_class, tc.course_name AS to_class,
       coalesce(tc.period, fc.period) AS period,
       m.moved_on, m.reason, m.moved_by
     FROM public.class_moves m
     JOIN public.students s ON s.id = m.student_uuid
     LEFT JOIN public.teachers f ON f.teacher_id = m.from_teacher_id
     LEFT JOIN public.teachers t ON t.teacher_id = m.to_teacher_id
     LEFT JOIN public.classes fc ON fc.class_id = m.from_class_id
     LEFT JOIN public.classes tc ON tc.class_id = m.to_class_id
     WHERE m.${column} = $1
     ORDER BY m.move_id DESC LIMIT 30`,
    [id],
  );
  return rows;
}

function describe(move: Move) {
  const from = move.from_class
    ? `${move.from_class} (${move.from_teacher})`
    : move.from_teacher;
  const to = move.to_class
    ? `${move.to_class} (${move.to_teacher})`
    : move.to_teacher;
  const period = move.period ? `, period ${move.period}` : "";
  if (!to) return `dropped ${from}${period}`;
  return from
    ? `from ${from} to ${to}${period}`
    : `${move.to_class ? "added" : "assigned"} to ${to}${period}`;
}

/**
 * The latest moves at a school, or one student's. Check that the person may
 * see the school or student first.
 */
export default async function Moves({
  user,
  ...of
}: { user: User } & ({ schoolId: string } | { studentId: string })) {
  const moves = await (
    "schoolId" in of
      ? loadMoves("school_id", of.schoolId)
      : loadMoves("student_uuid", of.studentId)
  ).catch(failed);
  return (
    <section className={`mt-6 p-5 ${boxClass}`}>
      <h2 className="mb-3 text-lg font-semibold">Recent moves</h2>
      {!moves ? (
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load the moves. Please try again later.
        </p>
      ) : moves.length === 0 ? (
        <p>No moves yet.</p>
      ) : (
        <DataList
          className="divide-y divide-zinc-100 dark:divide-zinc-900"
          itemClassName="py-2"
          columns={[
            ...("schoolId" in of ? [{ key: "student", label: "Student" }] : []),
            { key: "move", label: "Move" },
            { key: "period", label: "Period", type: "number", pick: true },
            { key: "date", label: "Date", type: "date" },
            { key: "by", label: "Moved by", pick: true },
            { key: "reason", label: "Reason" },
          ]}
          rows={moves.map((move) => ({
            id: move.move_id,
            values: [
              ...("schoolId" in of ? [move.student] : []),
              describe(move),
              move.period,
              move.moved_on,
              move.moved_by,
              move.reason,
            ],
            item: (
              <>
                {"schoolId" in of && (
                  <>
                    <Link
                      href={studentPath(user, move.student_uuid)}
                      className={linkClass}
                    >
                      {move.student}
                    </Link>{" "}
                  </>
                )}
                <span className="text-sm first-letter:capitalize">
                  {describe(move)}
                </span>
                <span className={`block break-words ${mutedClass}`}>
                  {[move.moved_on, `by ${move.moved_by}`, move.reason]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </>
            ),
          }))}
        />
      )}
    </section>
  );
}
