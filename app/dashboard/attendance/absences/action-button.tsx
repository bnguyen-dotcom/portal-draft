"use client";

import { useActionState } from "react";
import { secondaryClass } from "../../grades/styles";
import { cancelReport, undoReport } from "./actions";

const actions = { cancel: cancelReport, undo: undoReport };

/** Cancels a report, or takes back the days still to come. */
export default function ActionButton({
  action,
  reportId,
  label,
  about,
  question,
}: {
  action: keyof typeof actions;
  reportId: string;
  label: string;
  /** Which report it is, for screen readers. */
  about: string;
  question: string;
}) {
  const [state, run, isPending] = useActionState(
    () => actions[action](reportId),
    null,
  );
  return (
    <form
      action={run}
      onSubmit={(event) => {
        if (!confirm(question)) event.preventDefault();
      }}
    >
      <button type="submit" disabled={isPending} className={secondaryClass}>
        {isPending ? "Saving…" : label}
        <span className="sr-only"> {about}</span>
      </button>
      {state && (
        <p role="alert" className="mt-1 text-sm text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}
    </form>
  );
}
