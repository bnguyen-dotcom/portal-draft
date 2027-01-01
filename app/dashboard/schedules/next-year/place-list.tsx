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
import { placeInClass, takeOut } from "./place-actions";

export type PlaceRow = {
  id: string;
  name: string;
  student_id: string;
  grade: string;
  /** What they have in each slot. Null if that slot isn't for their grade. */
  classes: (string | null)[];
};
/** A period, or 0 for the classroom elementary students are in all day. */
export type Slot = {
  slot: number;
  classes: { value: string; label: string }[];
};

export const NO_CLASS = "No class";
const nameOf = (slot: number) => (slot ? `Period ${slot}` : "Classroom");

/** A school's students and next year's classes, to change several at once. */
export default function PlaceList({
  schoolId,
  students,
  slots,
}: {
  schoolId: string;
  students: PlaceRow[];
  slots: Slot[];
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState("");
  const columns = useMemo(
    (): Column[] => [
      { key: "select", label: "Select", plain: true, className: "w-16" },
      { key: "name", label: "Name" },
      { key: "id", label: "Student ID" },
      { key: "grade", label: "Next grade", type: "grade", pick: true },
      ...slots.map(({ slot }) => ({
        key: `slot${slot}`,
        label: nameOf(slot),
        pick: true,
        className: "min-w-28",
      })),
    ],
    [slots],
  );
  const rows = useMemo(
    () =>
      students.map((student): DataRow => ({
        id: student.id,
        values: [
          null,
          student.name,
          student.student_id,
          student.grade,
          ...student.classes,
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
    const ids = chosen.map(({ id }) => id);
    const [kind, value] = target.split(":");
    const result = await (
      kind === "out"
        ? takeOut(schoolId, ids, Number(value))
        : placeInClass(schoolId, ids, value)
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
              ...row.values.slice(4).map((value, index) =>
                value === NO_CLASS ? (
                  <span
                    key={index}
                    className="font-medium text-amber-700 dark:text-amber-400"
                  >
                    {value}
                  </span>
                ) : undefined,
              ),
            ],
          }))}
        />
      </Paged>
      <div className={`sticky bottom-0 mt-4 p-4 shadow-lg ${boxClass}`}>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
            Put the {chosen.length} selected in
            <select
              value={target}
              onChange={(event) => setTarget(event.target.value)}
              className={`max-w-full ${inputClass}`}
            >
              <option value="">Choose a class</option>
              {slots.map(({ slot, classes }) => (
                <optgroup key={slot} label={nameOf(slot)}>
                  {classes.map(({ value, label }) => (
                    <option key={value} value={`in:${value}`}>
                      {label}
                    </option>
                  ))}
                  <option value={`out:${slot}`}>
                    No class{slot ? ` in period ${slot}` : ""}
                  </option>
                </optgroup>
              ))}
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
        <p className={`mt-2 ${mutedClass}`}>
          A new class takes the place of the one they have in that period.
          {hidden > 0 &&
            ` ${hidden} more selected ${hidden === 1 ? "is" : "are"} hidden by your filters and won't change.`}
        </p>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
