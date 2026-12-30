"use client";

import Link from "next/link";
import { startTransition, useActionState, useState } from "react";
import { submitTo } from "../../../../submit-form";
import {
  inputClass,
  linkClass,
  mutedClass,
  primaryClass,
} from "../../../grades/styles";
import { SaveMessage } from "../../../users/access-fields";
import { changeClass } from "../../actions";

export type Option = {
  id: string;
  course: string;
  /** Such as "Baker, Daniel · Room 12". */
  detail: string;
  count: number;
  seats: number | null;
  /** Whether other students in the same grade take it. */
  isUsual: boolean;
  /** The other period in which they already have this course, if any. */
  alsoIn: number | null;
};

const DROP = "drop";

/** Picks a student's class for one period. */
export default function ClassForm({
  studentId,
  schoolId,
  grade,
  period,
  current,
  options,
  doneHref,
}: {
  studentId: string;
  schoolId: string;
  grade: string;
  period: number;
  /** The class they have now, or "" for none. */
  current: string;
  options: Option[];
  doneHref: string;
}) {
  const [choice, setChoice] = useState("");
  const [reason, setReason] = useState("");
  const [state, action, isPending] = useActionState(async () => {
    const result = await changeClass({
      studentId,
      schoolId,
      period,
      from: current,
      to: choice === DROP ? "" : choice,
      reason,
    }).catch(() => ({
      message: "Couldn't save. Please try again.",
      isError: true,
    }));
    if (!result?.isError) {
      startTransition(() => {
        setChoice("");
        setReason("");
      });
    }
    return result;
  }, null);

  const chosen = options.find(({ id }) => id === choice);
  const isFull = (item: Option) =>
    item.seats !== null && item.count >= item.seats;
  const needsReason = !!chosen && isFull(chosen);

  const group = (label: string, items: Option[]) =>
    items.length > 0 && (
      <fieldset className="mb-4 min-w-0">
        <legend className="mb-1 text-sm font-medium">{label}</legend>
        <ul className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {items.map((item) => (
            <li key={item.id}>
              <label className="flex cursor-pointer items-start gap-3 py-2">
                <input
                  type="radio"
                  name="class"
                  checked={choice === item.id}
                  onChange={() => setChoice(item.id)}
                  className="mt-1 size-4 shrink-0 accent-blue-600"
                />
                <span className="min-w-0 text-sm">
                  <span className="font-medium">{item.course}</span>
                  <span className={`block ${mutedClass}`}>
                    {item.detail} ·{" "}
                    {item.seats === null
                      ? `${item.count} ${item.count === 1 ? "student" : "students"}`
                      : `${item.count} of ${item.seats} seats`}
                  </span>
                  {(isFull(item) || item.alsoIn !== null) && (
                    <span className="block font-medium text-amber-700 dark:text-amber-400">
                      {[
                        isFull(item) && "Full",
                        item.alsoIn !== null &&
                          `Already has this course in period ${item.alsoIn}`,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  )}
                </span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    );

  return (
    <form
      onSubmit={submitTo(action)}
      className="mt-4 rounded-lg bg-zinc-50 p-4 dark:bg-zinc-900"
    >
      {options.length === 0 && (
        <p className="mb-4 text-sm">No other classes meet in this period.</p>
      )}
      {group(
        `Classes with grade ${grade} students`,
        options.filter((item) => item.isUsual),
      )}
      {group(
        "Other classes this period",
        options.filter((item) => !item.isUsual),
      )}
      {current && (
        <label className="mb-4 flex w-fit cursor-pointer items-center gap-3 text-sm font-medium">
          <input
            type="radio"
            name="class"
            checked={choice === DROP}
            onChange={() => setChoice(DROP)}
            className="size-4 accent-blue-600"
          />
          Drop this class, with nothing in its place
        </label>
      )}
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-sm font-medium">
          Reason {needsReason ? "(required, because it's full)" : "(optional)"}
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={200}
            required={needsReason}
            className={inputClass}
          />
        </label>
        <button
          type="submit"
          disabled={isPending || !choice}
          className={primaryClass}
        >
          {isPending ? "Saving…" : "Save"}
        </button>
        <Link
          href={doneHref}
          scroll={false}
          className={`flex h-10 items-center text-sm ${linkClass}`}
        >
          Close
        </Link>
      </div>
      <SaveMessage state={state} />
    </form>
  );
}
