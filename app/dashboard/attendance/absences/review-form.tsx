"use client";

import { useActionState, useState } from "react";
import { submitTo } from "../../../submit-form";
import { excuses, PERIODS } from "../../../lib/attendance-kinds";
import { inputClass, primaryClass } from "../../grades/styles";
import { type Result, reviewReport } from "./actions";
import { type Decision, decisions, MAX_REPLY } from "./rules";

const labelClass = "flex min-w-0 flex-col gap-1 text-sm font-medium";

/** The office decides what a report from a family means for attendance. */
export default function ReviewForm({
  reportId,
  student,
  suggested,
  showPeriods,
}: {
  reportId: string;
  student: string;
  /** The legal excuse that fits what the family chose, if one does. */
  suggested: string;
  /** It's part of a day, at a school that records periods. */
  showPeriods: boolean;
}) {
  const [decision, setDecision] = useState<Decision | "">(
    suggested ? "excused" : "",
  );
  const [state, action, isPending] = useActionState<Result, FormData>(
    reviewReport.bind(null, reportId),
    null,
  );
  return (
    <form
      onSubmit={submitTo(action)}
      aria-label={`Decision for ${student}`}
      className="mt-3 flex flex-wrap items-end gap-3"
    >
      <label className={labelClass}>
        Decision
        <select
          name="decision"
          required
          value={decision}
          onChange={(event) => setDecision(event.target.value as Decision)}
          className={inputClass}
        >
          <option value="">Choose</option>
          {Object.entries(decisions).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      {decision === "excused" && (
        <label className={labelClass}>
          Legal reason
          <select
            name="excuse"
            required
            defaultValue={suggested}
            className={inputClass}
          >
            <option value="">Choose a reason</option>
            {excuses.map((excuse) => (
              <option key={excuse}>{excuse}</option>
            ))}
          </select>
        </label>
      )}
      {showPeriods && decision !== "" && decision !== "no_change" && (
        <fieldset className="flex h-10 items-center gap-3 text-sm">
          <legend className="sr-only">Periods {student} missed</legend>
          <span aria-hidden="true">Missed:</span>
          {PERIODS.map((period) => (
            <label key={period} className="flex items-center gap-1">
              <input type="checkbox" name="period" value={period} />
              {period}
            </label>
          ))}
        </fieldset>
      )}
      <label className={`flex-1 basis-56 ${labelClass}`}>
        Reply to the family (optional)
        <input name="reply" maxLength={MAX_REPLY} className={inputClass} />
      </label>
      <button type="submit" disabled={isPending} className={primaryClass}>
        {isPending ? "Saving…" : "Save"}
        <span className="sr-only"> decision for {student}</span>
      </button>
      {state?.isError && (
        <p
          role="alert"
          className="basis-full text-sm text-red-600 dark:text-red-400"
        >
          {state.message}
        </p>
      )}
    </form>
  );
}
