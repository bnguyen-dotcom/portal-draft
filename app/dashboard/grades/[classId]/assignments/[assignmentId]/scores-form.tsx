"use client";

import { submitTo } from "../../../../../submit-form";
import { SaveMessage } from "../../../../users/access-fields";
import { saveScores } from "../../../actions";
import { formatScore, type Scale, type Score } from "../../../rules";
import { boxClass, inputClass, primaryClass } from "../../../styles";
import { useEdits } from "../../use-edits";

type Row = { id: string; name: string; value: Score };

const isWord = (value: string) => value === "missing" || value === "excused";

/** Everyone's score on one assignment, which the teacher can change. */
export default function ScoresForm({
  assignmentId,
  scale,
  points,
  canEdit,
  students,
}: {
  assignmentId: string;
  scale: Scale;
  points: number;
  canEdit: boolean;
  students: Row[];
}) {
  const { edits, edit, count, state, action, isPending } = useEdits(
    students,
    (changes) => saveScores(assignmentId, changes),
  );

  return (
    <form onSubmit={submitTo(action)}>
      <fieldset disabled={isPending} className="min-w-0">
        <ul
          className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
        >
          {students.map(({ id, name, value: saved }) => {
            const value = edits[id] ?? saved;
            return (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2"
              >
                <span className="min-w-0 font-medium break-words">{name}</span>
                {!canEdit ? (
                  <span
                    className={
                      saved === "missing"
                        ? "font-medium text-red-600 dark:text-red-400"
                        : ""
                    }
                  >
                    {formatScore(saved, scale, points)}
                  </span>
                ) : (
                  <span className="flex items-center gap-2 text-sm">
                    {scale === "percent" && !isWord(value) && (
                      <>
                        <input
                          aria-label={`Score for ${name}`}
                          inputMode="decimal"
                          pattern="[0-9]+(\.[0-9])?"
                          title={`A number from 0 to ${points}`}
                          value={value}
                          onChange={(event) =>
                            edit({ [id]: event.target.value })
                          }
                          className={`w-20 ${inputClass}`}
                        />
                        <span>/ {points}</span>
                      </>
                    )}
                    <select
                      aria-label={`Status for ${name}`}
                      value={scale === "1-4" || isWord(value) ? value : ""}
                      onChange={(event) => edit({ [id]: event.target.value })}
                      className={inputClass}
                    >
                      <option value="">
                        {scale === "1-4" ? "Not graded" : "Score"}
                      </option>
                      {scale === "1-4" &&
                        ["1", "2", "3", "4"].map((score) => (
                          <option key={score}>{score}</option>
                        ))}
                      <option value="missing">Missing</option>
                      <option value="excused">Excused</option>
                    </select>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </fieldset>
      {students.length === 0 && <p>No students in this class.</p>}
      {canEdit && students.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isPending || count === 0}
            className={primaryClass}
          >
            {isPending ? "Saving…" : "Save scores"}
          </button>
          {count > 0 && !isPending ? (
            <p className="text-sm">{count} not saved yet</p>
          ) : null}
          <SaveMessage state={count > 0 && !state?.isError ? null : state} />
        </div>
      )}
    </form>
  );
}
