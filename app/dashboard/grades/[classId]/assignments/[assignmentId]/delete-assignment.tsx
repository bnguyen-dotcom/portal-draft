"use client";

import { useState, useTransition } from "react";
import { SaveMessage } from "../../../../users/access-fields";
import { deleteAssignment, type SaveState } from "../../../actions";
import type { Term } from "../../../rules";

export default function DeleteAssignment({
  classId,
  term,
  assignmentId,
}: {
  classId: string;
  term: Term;
  assignmentId: string;
}) {
  const [state, setState] = useState<SaveState>(null);
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    if (
      !window.confirm(
        "Delete this assignment, everyone's scores on it, and all the work students handed in? The scores stay in each student's grade history, but the files can't be brought back.",
      )
    ) {
      return;
    }
    // It goes back to the class if it works.
    startTransition(async () => {
      setState(await deleteAssignment(classId, term, assignmentId));
    });
  }

  return (
    <div className="mt-6 flex flex-wrap items-center gap-4">
      <button
        type="button"
        onClick={handleClick}
        disabled={isPending}
        className="h-10 cursor-pointer rounded-lg border border-red-600 px-4 text-sm font-medium text-red-600 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 disabled:cursor-default disabled:opacity-60 dark:border-red-400 dark:text-red-400 dark:hover:bg-red-950"
      >
        {isPending ? "Deleting…" : "Delete assignment"}
      </button>
      <SaveMessage state={state} />
    </div>
  );
}
