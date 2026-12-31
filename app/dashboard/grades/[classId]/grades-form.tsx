"use client";

import Link from "next/link";
import { useMemo } from "react";
import { submitTo } from "../../../submit-form";
import { formatGrade } from "../../students/[id]/grades";
import { SaveMessage } from "../../users/access-fields";
import { ColumnHeading } from "../../lists/data-table";
import type { Column } from "../../lists/table-state";
import { ListTools, useList } from "../../lists/use-list";
import { saveGrades } from "../actions";
import { type GradeTerm, type Scale, termLabels } from "../rules";
import {
  boxClass,
  inputClass,
  linkClass,
  mutedClass,
  primaryClass,
  secondaryClass,
} from "../styles";
import { useEdits } from "./use-edits";

type Row = {
  id: string;
  name: string;
  student_id: string;
  grade: number | null;
  calculated: number | null;
  missing: number;
};

/** The class list with a term's grades, which its teacher can change. */
export default function GradesForm({
  classId,
  term,
  scale,
  canEdit,
  students,
}: {
  classId: string;
  term: GradeTerm;
  scale: Scale;
  canEdit: boolean;
  students: Row[];
}) {
  const { edits, edit, count, state, action, isPending } = useEdits(
    students.map(({ id, grade }) => ({ id, value: String(grade ?? "") })),
    (changes) => saveGrades(classId, term, changes),
  );
  const label = `${termLabels[term]} grade`;
  const isFinal = term === "final";

  const columns = useMemo<Column[]>(
    () => [
      { key: "name", label: "Student" },
      {
        key: "calculated",
        label: isFinal ? "Average" : "Calculated",
        type: "number",
      },
      ...(isFinal
        ? []
        : [{ key: "missing", label: "Missing", type: "number" as const }]),
      { key: "grade", label, type: "number" },
    ],
    [isFinal, label],
  );
  // By the saved grade, so a row doesn't jump away while someone types in it.
  const rows = useMemo(
    () =>
      students.map((student) => ({
        student,
        values: [
          student.name,
          student.calculated,
          ...(isFinal ? [] : [student.missing]),
          student.grade,
        ],
      })),
    [students, isFinal],
  );
  const { shown, total, tools } = useList(columns, rows);

  function fillCalculated() {
    edit(
      Object.fromEntries(
        students.flatMap(({ id, calculated }) =>
          calculated === null ? [] : [[id, String(calculated)]],
        ),
      ),
    );
  }

  return (
    <form onSubmit={submitTo(action)} className={`p-5 ${boxClass}`}>
      <h2 className="text-lg font-semibold">{label}s</h2>
      <p className={`mt-1 mb-4 ${mutedClass}`}>
        {isFinal
          ? "The average is of the fall and spring grades."
          : scale === "percent"
            ? "Calculated is points earned out of points possible. Missing work counts as 0. Excused and ungraded work doesn't count."
            : "Calculated is the average score. Missing, excused and ungraded work doesn't count."}
      </p>
      {students.length === 0 ? (
        <p>No students in this class.</p>
      ) : (
        <fieldset disabled={isPending} className="min-w-0">
          <ListTools
            tools={tools}
            shown={shown.length}
            total={total}
            note={
              canEdit
                ? "Saving includes students you can't see here."
                : undefined
            }
          />
          <div className="relative overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {columns.map((column) => (
                    <ColumnHeading
                      key={column.key}
                      column={column}
                      tools={total > 1 ? tools : null}
                      className="py-2 pr-4"
                    />
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {shown.map(({ student }) => (
                  <tr key={student.id}>
                    <td className="py-2 pr-4">
                      <Link
                        href={`/dashboard/grades/${classId}/students/${student.id}`}
                        className={linkClass}
                      >
                        {student.name}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 whitespace-nowrap">
                      {formatGrade(student.calculated, scale)}
                    </td>
                    {!isFinal && (
                      <td
                        className={`py-2 pr-4 ${student.missing > 0 ? "font-medium text-red-600 dark:text-red-400" : ""}`}
                      >
                        {student.missing}
                      </td>
                    )}
                    <td className="py-2 whitespace-nowrap">
                      {canEdit ? (
                        <input
                          aria-label={`${label} for ${student.name}`}
                          inputMode="numeric"
                          pattern={scale === "1-4" ? "[1-4]" : "100|[0-9]{1,2}"}
                          title={
                            scale === "1-4"
                              ? "1, 2, 3 or 4"
                              : "A whole number from 0 to 100"
                          }
                          value={
                            edits[student.id] ?? String(student.grade ?? "")
                          }
                          onChange={(event) =>
                            edit({ [student.id]: event.target.value })
                          }
                          className={`w-16 ${inputClass}`}
                        />
                      ) : (
                        formatGrade(student.grade, scale)
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </fieldset>
      )}
      {canEdit && students.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isPending || count === 0}
            className={primaryClass}
          >
            {isPending ? "Saving…" : "Save grades"}
          </button>
          <button
            type="button"
            onClick={fillCalculated}
            disabled={
              isPending || students.every((item) => item.calculated === null)
            }
            className={secondaryClass}
          >
            {isFinal ? "Use averages" : "Use calculated grades"}
          </button>
          {count > 0 && !isPending ? (
            <p className="text-sm">{count} not saved yet</p>
          ) : null}
          <SaveMessage state={count > 0 && !state?.isError ? null : state} />
        </div>
      )}
    </form>
  );
}
