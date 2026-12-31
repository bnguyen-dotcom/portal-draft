"use client";

import { useActionState, useRef, useState, useTransition } from "react";
import { submitTo } from "../../../submit-form";
import { addMaterial, removeMaterial } from "../../assignments/actions";
import FileLinks from "../../assignments/file-links";
import {
  type FileInfo,
  type HandIn,
  handInKinds,
  MAX_FILES,
  MAX_INSTRUCTIONS,
  MAX_LINKS,
} from "../../assignments/rules";
import { checkFiles, sendFile } from "../../assignments/upload";
import { SaveMessage } from "../../users/access-fields";
import { saveAssignment, type SaveState } from "../actions";
import type { AssignmentDetail } from "../data";
import type { Scale, Term } from "../rules";
import {
  inputClass,
  mutedClass,
  primaryClass,
  secondaryClass,
} from "../styles";

/** Adds an assignment, or edits the one it's given. */
export default function AssignmentForm({
  classId,
  term,
  scale,
  from,
  to,
  maxMegabytes,
  assignment,
  files = [],
}: {
  classId: string;
  term: Term;
  scale: Scale;
  from: string;
  to: string;
  maxMegabytes: number;
  assignment?: AssignmentDetail;
  /** The files it already has. */
  files?: FileInfo[];
}) {
  const form = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const nextRow = useRef(assignment?.links.length ?? 0);
  const [links, setLinks] = useState(
    () => assignment?.links.map((link, id) => ({ ...link, id })) ?? [],
  );
  const [handIn, setHandIn] = useState<HandIn>(assignment?.hand_in ?? "upload");
  const [hasChosen, setHasChosen] = useState(!!assignment);
  const [progress, setProgress] = useState("");
  const [removed, setRemoved] = useState<SaveState>(null);
  const [isRemoving, startRemoving] = useTransition();

  const [state, action, isPending] = useActionState(
    async (previous: SaveState, formData: FormData): Promise<SaveState> => {
      setRemoved(null);
      const chosen = Array.from(input.current?.files ?? []);
      const problem = checkFiles(
        chosen,
        MAX_FILES - files.length,
        maxMegabytes,
      );
      if (problem) return { message: problem, isError: true };
      const result = await saveAssignment(
        classId,
        term,
        assignment?.assignment_id ?? null,
        previous,
        formData,
      );
      if (!result?.id) return result;

      // Files need an assignment to belong to, so they go after it's saved.
      const failed: string[] = [];
      for (const file of chosen) {
        setProgress(`Uploading ${file.name}…`);
        const fileId = await sendFile(result.id, null, file);
        const isAdded =
          fileId !== null &&
          (await addMaterial(result.id, fileId, file.name).catch(() => false));
        if (!isAdded) failed.push(file.name);
      }
      setProgress("");
      if (input.current) input.current.value = "";
      if (!assignment) {
        form.current?.reset();
        setLinks([]);
        setHandIn("upload");
        setHasChosen(false);
      }
      return failed.length > 0
        ? {
            message: `The assignment is saved, but ${failed.join(", ")} couldn't be uploaded. Open the assignment to add ${failed.length === 1 ? "it" : "them"} again.`,
            isError: true,
          }
        : result;
    },
    null,
  );

  function addLink() {
    setLinks([...links, { id: nextRow.current++, label: "", url: "" }]);
    // Most work with a link is done on that site.
    if (!hasChosen) setHandIn("online");
  }

  function removeFile({ file_id, file_name }: FileInfo) {
    if (!assignment || !window.confirm(`Remove ${file_name}?`)) return;
    startRemoving(async () => {
      setRemoved(await removeMaterial(assignment.assignment_id, file_id));
    });
  }

  return (
    <form
      ref={form}
      onSubmit={submitTo(action)}
      className="mt-4 flex flex-col gap-5"
    >
      <div className="flex flex-wrap items-end gap-3">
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
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Instructions (optional)
        <textarea
          name="instructions"
          rows={3}
          maxLength={MAX_INSTRUCTIONS}
          defaultValue={assignment?.instructions}
          className={`${inputClass} h-auto py-2`}
        />
      </label>

      <fieldset className="min-w-0">
        <legend className="mb-1 text-sm font-medium">Links (optional)</legend>
        {links.map(({ id, label, url }, index) => (
          <div key={id} className="mb-2 flex flex-wrap items-center gap-2">
            <input
              name="link_url"
              aria-label={`Web address of link ${index + 1}`}
              placeholder="https://www.khanacademy.org/…"
              inputMode="url"
              maxLength={2000}
              defaultValue={url}
              className={`min-w-0 flex-[2_1_14rem] text-sm ${inputClass}`}
            />
            <input
              name="link_label"
              aria-label={`Name of link ${index + 1}`}
              placeholder="Name (optional)"
              maxLength={100}
              defaultValue={label}
              className={`min-w-0 flex-[1_1_9rem] text-sm ${inputClass}`}
            />
            <button
              type="button"
              aria-label={`Remove link ${index + 1}`}
              onClick={() => setLinks(links.filter((link) => link.id !== id))}
              className={secondaryClass}
            >
              Remove
            </button>
          </div>
        ))}
        {links.length < MAX_LINKS && (
          <button type="button" onClick={addLink} className={secondaryClass}>
            + Add a link
          </button>
        )}
      </fieldset>

      <div>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Files (optional)
          <input
            ref={input}
            type="file"
            multiple
            disabled={isPending}
            className="block w-full text-sm font-normal file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-zinc-300 file:bg-transparent file:px-4 file:font-medium hover:file:bg-zinc-100 disabled:opacity-60 dark:file:border-zinc-700 dark:hover:file:bg-zinc-900"
          />
        </label>
        <p className={`mt-1 ${mutedClass}`}>
          Up to {MAX_FILES} files of {maxMegabytes} MB each. They upload when
          you save.
        </p>
        {files.length > 0 && (
          <div className="mt-3">
            <FileLinks
              files={files}
              action={(file) => (
                <button
                  type="button"
                  disabled={isRemoving || isPending}
                  aria-label={`Remove ${file.file_name}`}
                  onClick={() => removeFile(file)}
                  className="cursor-pointer rounded text-red-600 hover:underline focus-visible:outline-2 focus-visible:outline-red-600 disabled:cursor-default disabled:opacity-60 dark:text-red-400"
                >
                  Remove
                </button>
              )}
            />
          </div>
        )}
        <SaveMessage state={removed} />
      </div>

      <label className="flex flex-col items-start gap-1 text-sm font-medium">
        How students hand it in
        <select
          name="hand_in"
          value={handIn}
          onChange={(event) => {
            setHandIn(event.target.value as HandIn);
            setHasChosen(true);
          }}
          className={inputClass}
        >
          {Object.entries(handInKinds).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : assignment ? "Save" : "Add assignment"}
        </button>
        {progress ? (
          <p role="status" className="text-sm">
            {progress}
          </p>
        ) : (
          <SaveMessage state={state} />
        )}
      </div>
    </form>
  );
}
