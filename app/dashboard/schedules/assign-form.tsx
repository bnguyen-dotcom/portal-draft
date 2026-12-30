"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { submitTo } from "../../submit-form";
import {
  boxClass,
  inputClass,
  linkClass,
  mutedClass,
  primaryClass,
} from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { assignStudents } from "./actions";

export type Column = {
  /** The teacher's id, or "" for students who don't have one. */
  id: string;
  name: string;
  /** Such as "Room 12 · 18 of 24 seats". */
  detail: string;
  students: { id: string; name: string; href: string }[];
};

export type Target = {
  id: string;
  label: string;
  isSameGrade: boolean;
  count: number;
  seats: number | null;
};

/** One grade's students by teacher. With `canEdit`, they can be moved. */
export default function AssignForm({
  schoolId,
  columns,
  targets,
  canEdit,
}: {
  schoolId: string;
  columns: Column[];
  targets: Target[];
  canEdit: boolean;
}) {
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [target, setTarget] = useState("");
  const [reason, setReason] = useState("");

  const chosen = columns.flatMap(({ id, students }) =>
    students
      .filter((student) => selected.has(student.id))
      .map((student) => ({ student: student.id, from: id })),
  );
  // Anyone who already has that teacher stays where they are.
  const moves = chosen.filter(({ from }) => from !== target);
  const [state, action, isPending] = useActionState(async () => {
    const result = await assignStudents(
      schoolId,
      target,
      moves,
      reason,
    ).catch(() => ({
      message: "Couldn't save. Please try again.",
      isError: true,
    }));
    if (!result?.isError) {
      startTransition(() => {
        setSelected(new Set());
        setReason("");
      });
    }
    return result;
  }, null);

  function select(ids: string[], isOn: boolean) {
    const next = new Set(selected);
    for (const id of ids) {
      if (isOn) next.add(id);
      else next.delete(id);
    }
    setSelected(next);
  }

  const room = targets.find(({ id }) => id === target);
  const total = (room?.count ?? 0) + moves.length;
  const isOver =
    !!room && room.seats !== null && moves.length > 0 && total > room.seats;
  const options = (isSameGrade: boolean) =>
    targets
      .filter((item) => item.isSameGrade === isSameGrade)
      .map(({ id, label }) => (
        <option key={id} value={id}>
          {label}
        </option>
      ));

  return (
    <form onSubmit={submitTo(action)}>
      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {columns.map(({ id, name, detail, students }) => {
          const ids = students.map((student) => student.id);
          return (
            <section key={id} className={boxClass}>
              <div className="border-b border-zinc-200 px-4 py-3 dark:border-zinc-800">
                <h2 className="font-semibold break-words">{name}</h2>
                <p className={mutedClass}>{detail}</p>
                {canEdit && students.length > 0 && (
                  <label className="mt-2 flex w-fit items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={ids.every((item) => selected.has(item))}
                      onChange={(event) => select(ids, event.target.checked)}
                      className="size-4 accent-blue-600"
                      aria-label={`Select everyone: ${name}`}
                    />
                    Select everyone
                  </label>
                )}
              </div>
              {students.length === 0 ? (
                <p className={`px-4 py-3 ${mutedClass}`}>Nobody</p>
              ) : (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
                  {students.map((student) => (
                    <li
                      key={student.id}
                      className="flex items-center gap-3 px-4 py-2"
                    >
                      {canEdit && (
                        <input
                          type="checkbox"
                          checked={selected.has(student.id)}
                          onChange={(event) =>
                            select([student.id], event.target.checked)
                          }
                          className="size-4 shrink-0 accent-blue-600"
                          aria-label={`Select ${student.name}`}
                        />
                      )}
                      <Link
                        href={student.href}
                        className={`min-w-0 text-sm break-words ${linkClass}`}
                      >
                        {student.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {canEdit && (
        <div className={`sticky bottom-0 mt-4 p-4 shadow-lg ${boxClass}`}>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
              Move {chosen.length} selected to
              <select
                value={target}
                onChange={(event) => setTarget(event.target.value)}
                className={inputClass}
              >
                <option value="">Choose a teacher</option>
                <optgroup label="This grade">{options(true)}</optgroup>
                <optgroup label="Other grades">{options(false)}</optgroup>
              </select>
            </label>
            <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-sm font-medium">
              Reason {isOver ? "(required)" : "(optional)"}
              <input
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={200}
                required={isOver}
                className={inputClass}
              />
            </label>
            <button
              type="submit"
              disabled={isPending || !target || moves.length === 0}
              className={primaryClass}
            >
              {isPending ? "Moving…" : "Move"}
            </button>
          </div>
          {isOver && (
            <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
              That makes {total} students for {room.seats} seats. To go over,
              give a reason.
            </p>
          )}
          {room && !room.isSameGrade && (
            <p className="mt-2 text-sm font-medium text-amber-700 dark:text-amber-400">
              This teacher doesn&apos;t have this grade now, so it would become
              a combination class.
            </p>
          )}
          <SaveMessage state={state} />
        </div>
      )}
    </form>
  );
}
