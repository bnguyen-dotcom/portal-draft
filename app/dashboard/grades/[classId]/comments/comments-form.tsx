"use client";

import Link from "next/link";
import { submitTo } from "../../../../submit-form";
import { formatGrade } from "../../../students/[id]/grades";
import DataList from "../../../lists/data-list";
import { SaveMessage } from "../../../users/access-fields";
import { saveComments } from "../../actions";
import { MAX_COMMENT, type Scale, type Term } from "../../rules";
import { boxClass, linkClass, mutedClass, primaryClass } from "../../styles";
import { useEdits } from "../use-edits";

type Row = { id: string; name: string; grade: number | null; value: string };

/** A comment box for everyone in the class, which the teacher can fill in. */
export default function CommentsForm({
  classId,
  term,
  scale,
  canEdit,
  students,
}: {
  classId: string;
  term: Term;
  scale: Scale;
  canEdit: boolean;
  students: Row[];
}) {
  const { edits, edit, count, state, action, isPending } = useEdits(
    students,
    (changes) => saveComments(classId, term, changes),
  );

  if (students.length === 0) return <p>No students in this class.</p>;
  return (
    <form onSubmit={submitTo(action)}>
      {canEdit && (
        <p className={`mb-4 ${mutedClass}`}>
          Comments are optional. Students and parents can see them as soon as
          you save, and they&apos;re printed on report cards.
        </p>
      )}
      <fieldset disabled={isPending} className="min-w-0">
        <DataList
          isForm
          className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
          itemClassName="px-4 py-3"
          note={
            canEdit ? "Saving includes students you can't see here." : undefined
          }
          columns={[
            { key: "name", label: "Student" },
            { key: "grade", label: "Grade", type: "number" },
            { key: "comment", label: "Comment", pick: true },
          ]}
          rows={students.map(({ id, name, grade, value: saved }) => {
            const value = edits[id] ?? saved;
            return {
              id,
              values: [name, grade, saved ? "Written" : "Not written"],
              item: (
                <>
                  <p className="font-medium break-words">
                    <Link
                      href={`/dashboard/grades/${classId}/students/${id}`}
                      className={linkClass}
                    >
                      {name}
                    </Link>{" "}
                    <span className={`font-normal ${mutedClass}`}>
                      {formatGrade(grade, scale)}
                    </span>
                  </p>
                  {canEdit ? (
                    <>
                      <textarea
                        aria-label={`Comment for ${name}`}
                        rows={2}
                        maxLength={MAX_COMMENT}
                        value={value}
                        onChange={(event) => edit({ [id]: event.target.value })}
                        className="mt-2 block w-full rounded-lg border border-zinc-400 bg-white px-3 py-2 text-sm outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-950"
                      />
                      {value.length > MAX_COMMENT - 100 && (
                        <p className={`mt-1 ${mutedClass}`}>
                          {MAX_COMMENT - value.length} characters left
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-1 text-sm break-words">
                      {saved || "No comment"}
                    </p>
                  )}
                </>
              ),
            };
          })}
        />
      </fieldset>
      {canEdit && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={isPending || count === 0}
            className={primaryClass}
          >
            {isPending ? "Saving…" : "Save comments"}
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
