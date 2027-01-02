"use client";

import { useActionState } from "react";
import { secondaryClass } from "../../../grades/styles";
import { removeGuardian } from "./actions";

export default function RemoveButton({
  studentId,
  guardianId,
  version,
  question,
}: {
  studentId: string;
  guardianId: string;
  version: string;
  question: string;
}) {
  const [state, action, isPending] = useActionState(
    () => removeGuardian(studentId, guardianId, version),
    null,
  );
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!confirm(question)) event.preventDefault();
      }}
    >
      <button type="submit" disabled={isPending} className={secondaryClass}>
        {isPending ? "Removing…" : "Remove guardian"}
      </button>
      {state && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
