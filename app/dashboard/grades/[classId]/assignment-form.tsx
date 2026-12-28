"use client";

import { useActionState, useRef } from "react";
import { submitTo } from "../../../submit-form";
import { SaveMessage } from "../../users/access-fields";
import { saveAssignment, type SaveState } from "../actions";
import type { Assignment } from "../data";
import type { Scale, Term } from "../rules";
import { inputClass, primaryClass } from "../styles";

/** Adds an assignment, or edits the one it's given. */
export default function AssignmentForm({
  classId,
  term,
  scale,
  from,
  to,
  assignment,
}: {
  classId: string;
  term: Term;
  scale: Scale;
  from: string;
  to: string;
  assignment?: Assignment;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, isPending] = useActionState(
    async (previous: SaveState, formData: FormData) => {
      const result = await saveAssignment(
        classId,
        term,
        assignment?.assignment_id ?? null,
        previous,
        formData,
      );
      if (!assignment && !result?.isError) form.current?.reset();
      return result;
    },
    null,
  );
  return (
    <form
      ref={form}
      onSubmit={submitTo(action)}
      className="mt-4 flex flex-wrap items-end gap-3"
    >
      <label className="flex min-w-0 grow flex-col gap-1 text-sm font-medium">
        Title
        <input
          name="title"
          required
          maxLength={100}
          defaultValue={assignment?.title}
          className={`w-full ${inputClass}`}
        />
      </label>
      {scale === "percent" && (
        <label className="flex flex-col gap-1 text-sm font-medium">
          Points
          <input
            name="points"
            type="number"
            required
            min={0.5}
            max={1000}
            step={0.1}
            defaultValue={assignment?.points}
            className={`w-24 ${inputClass}`}
          />
        </label>
      )}
      <label className="flex flex-col gap-1 text-sm font-medium">
        Due
        <input
          name="due_on"
          type="date"
          required
          min={from}
          max={to}
          defaultValue={assignment?.due_on}
          className={inputClass}
        />
      </label>
      <button type="submit" disabled={isPending} className={primaryClass}>
        {isPending ? "Saving…" : assignment ? "Save" : "Add"}
      </button>
      <SaveMessage state={state} />
    </form>
  );
}
