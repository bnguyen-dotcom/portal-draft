"use client";

import { useActionState, useState } from "react";
import { submitTo } from "../../../../../submit-form";
import { SaveMessage } from "../../../../users/access-fields";
import { correctComment } from "../../../actions";
import { MAX_COMMENT, type Term, termLabels } from "../../../rules";
import { inputClass, mutedClass, primaryClass } from "../../../styles";

/** Changes or removes a comment its teacher wrote, with a reason. */
export default function CorrectCommentForm({
  classId,
  studentId,
  current,
}: {
  classId: string;
  studentId: string;
  current: Record<Term, string | null>;
}) {
  const [term, setTerm] = useState<Term | "">("");
  const [comment, setComment] = useState("");
  const [reason, setReason] = useState("");
  const [state, action, isPending] = useActionState(async () => {
    if (!term) return null;
    const result = await correctComment(classId, studentId, term, {
      old: current[term] ?? "",
      value: comment,
      reason,
    }).catch(() => ({
      message: "Couldn't save. Please try again.",
      isError: true,
    }));
    if (!result?.isError) {
      setTerm("");
      setComment("");
      setReason("");
    }
    return result;
  }, null);
  const written = (["fall", "spring"] as const).filter((item) => current[item]);

  return (
    <form onSubmit={submitTo(action)}>
      {written.length === 0 ? (
        <p>There are no teacher comments to correct.</p>
      ) : (
        <>
          <p className={`mb-4 ${mutedClass}`}>
            The old comment, the new one, your name and your reason stay in the
            change history. To remove a comment, clear the box.
          </p>
          <div className="flex flex-col gap-3">
            <label className="flex flex-col items-start gap-1 text-sm font-medium">
              Comment to correct
              <select
                required
                value={term}
                onChange={(event) => {
                  const chosen = event.target.value as Term;
                  setTerm(chosen);
                  setComment(current[chosen] ?? "");
                }}
                className={inputClass}
              >
                <option value="" disabled>
                  Choose
                </option>
                {written.map((item) => (
                  <option key={item} value={item}>
                    {termLabels[item]}
                  </option>
                ))}
              </select>
            </label>
            {term && (
              <>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Comment
                  <textarea
                    rows={3}
                    maxLength={MAX_COMMENT}
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    className="w-full rounded-lg border border-zinc-400 bg-white px-3 py-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950"
                  />
                </label>
                <label className="flex flex-col gap-1 text-sm font-medium">
                  Reason
                  <input
                    required
                    minLength={5}
                    maxLength={500}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                    className={`w-full ${inputClass}`}
                  />
                </label>
                <button
                  type="submit"
                  disabled={isPending}
                  className={`self-start ${primaryClass}`}
                >
                  {isPending ? "Saving…" : "Correct comment"}
                </button>
              </>
            )}
          </div>
        </>
      )}
      <div className="mt-3">
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
