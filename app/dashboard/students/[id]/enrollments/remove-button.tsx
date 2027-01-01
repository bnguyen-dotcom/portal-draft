"use client";

import { useActionState } from "react";
import { secondaryClass } from "../../../grades/styles";
import { removeEnrollment } from "./actions";

export default function RemoveButton({
  studentId,
  enrollmentId,
}: {
  studentId: string;
  enrollmentId: string;
}) {
  const [state, action, isPending] = useActionState(
    () => removeEnrollment(studentId, enrollmentId),
    null,
  );
  return (
    <form
      action={action}
      onSubmit={(event) => {
        if (!confirm("Remove this enrollment? This can't be undone.")) {
          event.preventDefault();
        }
      }}
    >
      <button type="submit" disabled={isPending} className={secondaryClass}>
        {isPending ? "Removing…" : "Remove enrollment"}
      </button>
      {state && (
        <p role="alert" className="mt-2 text-sm text-red-600 dark:text-red-400">
          {state.error}
        </p>
      )}
    </form>
  );
}
