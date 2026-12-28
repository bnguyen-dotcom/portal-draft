"use client";

import { useActionState, useRef } from "react";
import { submitTo } from "../../../../../submit-form";
import { SaveMessage } from "../../../../users/access-fields";
import { correctGrade, type SaveState } from "../../../actions";
import {
  type GradeTerm,
  gradeTerms,
  type Scale,
  termLabels,
} from "../../../rules";
import { inputClass, mutedClass, primaryClass } from "../../../styles";

export default function CorrectForm({
  classId,
  studentId,
  scale,
  current,
}: {
  classId: string;
  studentId: string;
  scale: Scale;
  current: Record<GradeTerm, number | null>;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [state, action, isPending] = useActionState(
    async (previous: SaveState, formData: FormData) => {
      const result = await correctGrade(
        classId,
        studentId,
        current,
        previous,
        formData,
      );
      if (!result?.isError) form.current?.reset();
      return result;
    },
    null,
  );
  return (
    <form ref={form} onSubmit={submitTo(action)}>
      <p className={`mb-4 ${mutedClass}`}>
        The old grade, the new one, your name and your reason stay in the change
        history.
      </p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 text-sm font-medium">
          Grade to correct
          <select name="term" required defaultValue="" className={inputClass}>
            <option value="" disabled>
              Choose
            </option>
            {gradeTerms.map((term) => (
              <option key={term} value={term}>
                {termLabels[term]} (now {current[term] ?? "none"})
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          New grade
          <input
            name="grade"
            inputMode="numeric"
            required
            pattern={scale === "1-4" ? "[1-4]" : "100|[0-9]{1,2}"}
            title={
              scale === "1-4" ? "1, 2, 3 or 4" : "A whole number from 0 to 100"
            }
            className={`w-24 ${inputClass}`}
          />
        </label>
        <label className="flex min-w-0 grow flex-col gap-1 text-sm font-medium">
          Reason
          <input
            name="reason"
            required
            minLength={5}
            maxLength={500}
            className={`w-full ${inputClass}`}
          />
        </label>
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Correct grade"}
        </button>
      </div>
      <div className="mt-3">
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
