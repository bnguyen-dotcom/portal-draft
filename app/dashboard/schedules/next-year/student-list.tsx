"use client";

import { startTransition, useActionState, useMemo, useState } from "react";
import { submitTo } from "../../../submit-form";
import {
  boxClass,
  inputClass,
  mutedClass,
  primaryClass,
} from "../../grades/styles";
import { type DataRow, TableView } from "../../lists/data-table";
import { Paged } from "../../lists/page-bar";
import type { Column } from "../../lists/table-state";
import { ListTools, useList } from "../../lists/use-list";
import { SaveMessage } from "../../users/access-fields";
import type { Option } from "../manage-forms";
import type { Choice } from "./move-up";
import { planStudents } from "./plan-actions";

export type StudentRow = {
  id: string;
  name: string;
  student_id: string;
  grade: string;
  step: string;
  needs: boolean;
  nextGrade: string | null;
  nextSchool: string | null;
};

const columns: Column[] = [
  { key: "select", label: "Select", plain: true, className: "w-16" },
  { key: "name", label: "Name" },
  { key: "id", label: "Student ID" },
  { key: "grade", label: "Grade now", type: "grade" },
  { key: "step", label: "Next year", pick: true },
  { key: "nextGrade", label: "Next grade", type: "grade" },
  { key: "nextSchool", label: "Next school", pick: true },
];

/** A school's students, to choose where several of them go at once. */
export default function StudentList({
  schoolId,
  students,
  schools,
}: {
  schoolId: string;
  students: StudentRow[];
  /** The other schools in the district. */
  schools: Option[];
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState("");
  const rows = useMemo(
    () =>
      students.map((student): DataRow => ({
        id: student.id,
        values: [
          null,
          student.name,
          student.student_id,
          student.grade,
          student.step,
          student.nextGrade,
          student.nextSchool,
        ],
      })),
    [students],
  );
  const { shown, visible, pages, isShort, total, tools } = useList(
    columns,
    rows,
  );

  // Only students who are in the list now, so nobody is changed unseen.
  const chosen = shown.filter(({ id }) => selected.has(id));
  const hidden = selected.size - chosen.length;

  function select(ids: string[], isOn: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (isOn) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  }

  const [state, action, isPending] = useActionState(async () => {
    const isSchool = target.startsWith("school:");
    const result = await planStudents(
      schoolId,
      chosen.map(({ id }) => id),
      isSchool ? "school" : (target as Choice),
      isSchool ? target.slice("school:".length) : null,
    ).catch(() => ({
      message: "Couldn't save. Please try again.",
      isError: true,
    }));
    if (!result?.isError) {
      startTransition(() => {
        setSelected(new Set());
        setTarget("");
      });
    }
    return result;
  }, null);

  const needs = new Set(
    students.filter((student) => student.needs).map(({ id }) => id),
  );
  const isAll = shown.length > 0 && chosen.length === shown.length;
  return (
    <form onSubmit={submitTo(action)}>
      <ListTools tools={tools} shown={shown.length} total={total} />
      {shown.length > 0 && (
        <label className="mb-3 flex w-fit items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={isAll}
            onChange={(event) =>
              select(
                shown.map(({ id }) => id),
                event.target.checked,
              )
            }
            className="size-4 accent-blue-600"
          />
          Select all {shown.length} in this list
          {!isShort && pages.pageCount > 1 && ", on every page"}
        </label>
      )}
      <Paged pages={pages} isShort={isShort}>
        <TableView
          columns={tools.columns}
          tools={total > 1 ? tools : null}
          rows={visible.map((row) => ({
            ...row,
            cells: [
              <input
                key="select"
                type="checkbox"
                checked={selected.has(row.id)}
                onChange={(event) => select([row.id], event.target.checked)}
                aria-label={`Select ${row.values[1]}`}
                className="size-4 accent-blue-600"
              />,
              undefined,
              undefined,
              undefined,
              needs.has(row.id) ? (
                <span
                  key="step"
                  className="font-medium text-amber-700 dark:text-amber-400"
                >
                  {row.values[4]}
                </span>
              ) : undefined,
            ],
          }))}
        />
      </Paged>
      <div className={`sticky bottom-0 mt-4 p-4 shadow-lg ${boxClass}`}>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            Next year, the {chosen.length} selected
            <select
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              className={inputClass}
            >
              <option value="">Choose what happens</option>
              <option value="usual">Move up a grade here</option>
              <option value="repeat">Repeat this grade here</option>
              <option value="leaving">Aren&apos;t coming back</option>
              <optgroup label="Move up at another school">
                {schools.map(({ value, label }) => (
                  <option key={value} value={`school:${value}`}>
                    {label}
                  </option>
                ))}
              </optgroup>
            </select>
          </label>
          <button
            type="submit"
            disabled={isPending || !target || chosen.length === 0}
            className={primaryClass}
          >
            {isPending ? "Saving…" : "Save"}
          </button>
        </div>
        {hidden > 0 && (
          <p className={`mt-2 ${mutedClass}`}>
            {hidden} more selected {hidden === 1 ? "is" : "are"} hidden by your
            filters and won&apos;t change.
          </p>
        )}
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
