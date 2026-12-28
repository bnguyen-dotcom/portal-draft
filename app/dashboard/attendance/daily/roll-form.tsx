"use client";

import { useActionState, useState } from "react";
import {
  excuses,
  isExcused,
  isPartDay,
  kinds,
  PERIODS,
} from "../../../lib/attendance-kinds";
import { saveRoll, type RollEntry } from "../actions";
import { submitTo } from "../../../submit-form";

export type RollStudent = {
  id: string;
  name: string;
  student_id: string;
  kind: string | null;
  reason: string | null;
  periods: number[] | null;
};

const selectClass =
  "h-9 max-w-full rounded-lg border border-zinc-400 bg-white px-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950";

const toEntry = ({ id, kind, reason, periods }: RollStudent): RollEntry => ({
  student_uuid: id,
  kind: kind ?? "present",
  reason: reason ?? "",
  periods: periods ?? [],
});

export default function RollForm({
  schoolId,
  grade,
  day,
  showPeriods,
  students,
}: {
  schoolId: string;
  grade: string;
  day: string;
  showPeriods: boolean;
  students: RollStudent[];
}) {
  const [entries, setEntries] = useState(() => students.map(toEntry));
  const [state, action, isPending] = useActionState(async () => {
    // Send only what changed, with what it was, so two people working on the
    // same list don't undo each other's changes.
    const changes = entries.flatMap((entry, index) => {
      const before = toEntry(students[index]);
      return JSON.stringify(entry) === JSON.stringify(before)
        ? []
        : [{ ...entry, old_kind: before.kind }];
    });
    return saveRoll({ schoolId, grade, day, changes });
  }, null);

  const update = (index: number, change: Partial<RollEntry>) =>
    setEntries((current) =>
      current.map((entry, i) => (i === index ? { ...entry, ...change } : entry)),
    );

  return (
    <form onSubmit={submitTo(action)}>
      <ul className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950">
        {students.map((student, index) => {
          const { kind, reason, periods } = entries[index];
          return (
            <li
              key={student.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2"
            >
              <span className="w-56 min-w-0">
                <span className="block truncate font-medium">{student.name}</span>
                <span className="text-xs text-zinc-600 dark:text-zinc-400">
                  {student.student_id}
                </span>
              </span>
              <select
                aria-label={`Attendance for ${student.name}`}
                value={kind}
                onChange={(event) =>
                  update(index, {
                    kind: event.target.value,
                    reason: "",
                    periods: [],
                  })
                }
                className={selectClass}
              >
                <option value="present">Present</option>
                {Object.entries(kinds).map(([value, { label }]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
              {isExcused(kind) && (
                <select
                  aria-label={`Reason for ${student.name}`}
                  required
                  value={reason}
                  onChange={(event) =>
                    update(index, { reason: event.target.value })
                  }
                  className={selectClass}
                >
                  <option value="">Choose a reason</option>
                  {excuses.map((excuse) => (
                    <option key={excuse}>{excuse}</option>
                  ))}
                </select>
              )}
              {showPeriods && isPartDay(kind) && (
                <fieldset className="flex items-center gap-3 text-sm">
                  <legend className="sr-only">
                    Periods {student.name} missed
                  </legend>
                  <span aria-hidden="true">Missed:</span>
                  {PERIODS.map((period) => (
                    <label key={period} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={periods.includes(period)}
                        onChange={(event) =>
                          update(index, {
                            periods: event.target.checked
                              ? [...periods, period].sort()
                              : periods.filter((item) => item !== period),
                          })
                        }
                      />
                      {period}
                    </label>
                  ))}
                </fieldset>
              )}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button
          type="submit"
          disabled={isPending}
          className="h-11 cursor-pointer rounded-lg bg-blue-600 px-5 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:opacity-60"
        >
          {isPending ? "Saving…" : "Confirm attendance"}
        </button>
        {state?.error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
