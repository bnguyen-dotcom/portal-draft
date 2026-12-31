"use client";

import { useRef, useState, useTransition } from "react";
import type { SaveState } from "../grades/actions";
import { mutedClass, primaryClass, secondaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { handIn, takeBack } from "./actions";
import FileLinks from "./file-links";
import { type FileInfo, type HandIn as Kind, MAX_FILES } from "./rules";
import { checkFiles, sendFile } from "./upload";

/** Lets a student hand in an assignment, add to it or take it back. */
export default function HandIn({
  assignmentId,
  studentId,
  kind,
  isHandedIn,
  files,
  maxMegabytes,
}: {
  assignmentId: string;
  studentId: string;
  kind: Kind;
  isHandedIn: boolean;
  files: FileInfo[];
  maxMegabytes: number;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState(0);
  const [progress, setProgress] = useState("");
  const [state, setState] = useState<SaveState>(null);
  const [isPending, startTransition] = useTransition();
  const room = MAX_FILES - files.length;

  const save = (action: () => Promise<SaveState>) => {
    setState(null);
    startTransition(async () => {
      const result = await action().catch(() => ({
        message: "Couldn't save. Please try again.",
        isError: true,
      }));
      setProgress("");
      setState(result);
    });
  };

  const upload = () =>
    save(async () => {
      const list = Array.from(input.current?.files ?? []);
      const problem = checkFiles(list, room, maxMegabytes);
      if (problem) return { message: problem, isError: true };
      const sent = [];
      for (const file of list) {
        setProgress(`Uploading ${file.name}…`);
        const fileId = await sendFile(assignmentId, studentId, file);
        if (!fileId) {
          return {
            message: `${file.name} couldn't be uploaded, so nothing was handed in. Please try again.`,
            isError: true,
          };
        }
        sent.push({ fileId, name: file.name });
      }
      setProgress("Handing in…");
      const result = await handIn(assignmentId, studentId, sent);
      if (!result?.isError && input.current) {
        input.current.value = ""; // Lets the same file be chosen again.
        setChosen(0);
      }
      return result;
    });

  const remove = (fileId: string | null, question: string) => {
    if (!window.confirm(question)) return;
    save(() => takeBack(assignmentId, studentId, fileId));
  };

  return (
    <div className="flex flex-col gap-4">
      {files.length > 0 && (
        <FileLinks
          files={files}
          action={({ file_id, file_name }) => (
            <button
              type="button"
              disabled={isPending}
              aria-label={`Take back ${file_name}`}
              onClick={() =>
                remove(file_id, `Take back ${file_name}? It will be deleted.`)
              }
              className="cursor-pointer rounded text-red-600 hover:underline focus-visible:outline-2 focus-visible:outline-red-600 disabled:cursor-default disabled:opacity-60 dark:text-red-400"
            >
              Take back
            </button>
          )}
        />
      )}
      {kind === "upload" && room > 0 && (
        <div>
          <label htmlFor="work" className="mb-1.5 block text-sm font-medium">
            {isHandedIn ? "Hand in more files" : "Your files"}
          </label>
          <input
            ref={input}
            id="work"
            type="file"
            multiple
            disabled={isPending}
            onChange={(event) => {
              setChosen(event.currentTarget.files?.length ?? 0);
              setState(null);
            }}
            aria-describedby="work-hint"
            className="block w-full text-sm file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border file:border-solid file:border-zinc-300 file:bg-transparent file:px-4 file:font-medium hover:file:bg-zinc-100 disabled:opacity-60 dark:file:border-zinc-700 dark:hover:file:bg-zinc-900"
          />
          <p id="work-hint" className={`mt-1.5 ${mutedClass}`}>
            A document, photo or any other file, up to {maxMegabytes} MB each.
            You can change it until it&apos;s graded.
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {kind === "upload" && room > 0 && (
          <button
            type="button"
            onClick={upload}
            disabled={isPending || chosen === 0}
            className={primaryClass}
          >
            {isPending ? "Working…" : "Hand in"}
          </button>
        )}
        {kind === "online" && !isHandedIn && (
          <button
            type="button"
            onClick={() => save(() => handIn(assignmentId, studentId, []))}
            disabled={isPending}
            className={primaryClass}
          >
            {isPending ? "Saving…" : "Mark as done"}
          </button>
        )}
        {isHandedIn && files.length === 0 && (
          <button
            type="button"
            onClick={() =>
              remove(null, "Tell your teacher this isn't done after all?")
            }
            disabled={isPending}
            className={secondaryClass}
          >
            Not done yet
          </button>
        )}
        {progress ? (
          <p role="status" className="text-sm">
            {progress}
          </p>
        ) : (
          <SaveMessage state={state} />
        )}
      </div>
    </div>
  );
}
