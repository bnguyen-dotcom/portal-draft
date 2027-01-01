"use client";

import { useActionState, useState } from "react";
import {
  excuses,
  isExcused,
  isKind,
  isPartDay,
  kinds,
  PERIODS,
} from "../../../lib/attendance-kinds";
import DataList from "../../lists/data-list";
import {
  describePart,
  type Part,
  type Reason,
  reasons,
  type Status,
  statuses,
} from "../absences/rules";
import { saveRoll, type RollEntry } from "../actions";
import { submitTo } from "../../../submit-form";

export type RollStudent = {
  id: string;
  name: string;
  student_id: string;
  kind: string | null;
  reason: string | null;
  periods: number[] | null;
  /** What the family told the office about this day. */
  report: {
    part: Part;
    reason: Reason;
    status: Status;
    leaves: string | null;
    arrives: string | null;
  } | null;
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
  classId,
  day,
  showPeriods,
  students,
}: {
  schoolId: string;
  /** Empty when it's for one class. */
  grade: string;
  classId?: string;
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
    return saveRoll({ schoolId, grade, classId, day, changes });
  }, null);

  const update = (index: number, change: Partial<RollEntry>) =>
    setEntries((current) =>
      current.map((entry, i) =>
        i === index ? { ...entry, ...change } : entry,
      ),
    );

  return (
    <form onSubmit={submitTo(action)}>
      <DataList
        isForm
        className="divide-y divide-zinc-200 rounded-xl border border-zinc-200 bg-white dark:divide-zinc-800 dark:border-zinc-800 dark:bg-zinc-950"
        itemClassName="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2"
        note="Confirming covers everyone, including students you can't see here"
        columns={[
          { key: "name", label: "Student" },
          { key: "id", label: "Student ID" },
          { key: "kind", label: "Saved attendance", pick: true },
        ]}
        rows={students.map((student, index) => {
          const { kind, reason, periods } = entries[index];
          const saved = student.kind;
          return {
            id: student.id,
            // As it was saved, so a row doesn't move while they mark it.
            values: [
              student.name,
              student.student_id,
              isKind(saved) ? kinds[saved].label : "Present",
            ],
            item: (
              <>
                <span className="w-56 min-w-0">
                  <span className="block truncate font-medium">
                    {student.name}
                  </span>
                  <span className="text-xs text-zinc-600 dark:text-zinc-400">
                    {student.student_id}
                  </span>
                  {student.report && (
                    <span className="block text-xs">
                      Family reported:{" "}
                      {describePart(
                        student.report.part,
                        student.report.leaves,
                        student.report.arrives,
                      )}
                      . {reasons[student.report.reason].label}.{" "}
                      {statuses[student.report.status]}.
                    </span>
                  )}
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
              </>
            ),
          };
        })}
      />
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
