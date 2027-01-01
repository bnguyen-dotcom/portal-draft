"use client";

import { useId, useRef, useState } from "react";
import { cleanFileName, formatSize } from "../assignments/rules";
import { checkFiles } from "../assignments/upload";
import { mutedClass, primaryClass, secondaryClass } from "../grades/styles";
import { postToStorage } from "../students/[id]/post-to-storage";
import { SaveMessage } from "../users/access-fields";
import type { Draft } from "./drafts";
import Editor from "./editor";
import {
  finishAttaching,
  removeAttached,
  startAttaching,
} from "./file-actions";
import { MAX_ATTACHED, MAX_ATTACHED_MB } from "./file-limits";
import Icon from "./icons";
import type { DraftStatus } from "./use-draft";

const statuses = {
  saving: "Saving draft…",
  saved: "Draft saved",
  failed: "Couldn't save the draft. Copy your text to be safe.",
};

type Attached = {
  key: number;
  name: string;
  size: number;
  /** Set once it has been uploaded. */
  fileId?: string;
  hasFailed?: boolean;
};

async function upload(file: File) {
  try {
    const place = await startAttaching(file.type);
    if (!place || !(await postToStorage(place, file))) return null;
    const isKept = await finishAttaching(place.fileId, file.name);
    return isKept ? place.fileId : null;
  } catch {
    return null;
  }
}

/** The text of a message, its files, and the button that sends it. */
export default function MessageBox({
  label,
  isPending,
  isReady = true,
  state,
  first,
  draft,
}: {
  label: string;
  isPending: boolean;
  /** Whether everything else has been filled in. */
  isReady?: boolean;
  state: { message: string; isError: boolean } | null;
  /** The draft it starts with, if there is one. */
  first: Pick<Draft, "rich" | "files"> | null;
  draft: { status: DraftStatus; onDiscard: () => void };
}) {
  const [files, setFiles] = useState<Attached[]>(() =>
    (first?.files ?? []).map(({ file_id, file_name, size }, index) => ({
      // Files added later count up from 0.
      key: -1 - index,
      name: file_name,
      size,
      fileId: file_id,
    })),
  );
  const [problem, setProblem] = useState("");
  const nextKey = useRef(0);
  const removed = useRef(new Set<number>());
  const picker = useRef<HTMLInputElement>(null);
  const hintId = useId();

  async function attach(chosen: File[]) {
    const wrong = checkFiles(
      chosen,
      MAX_ATTACHED - files.length,
      MAX_ATTACHED_MB,
    );
    setProblem(wrong ?? "");
    if (wrong) return;
    const added = chosen.map((file) => ({
      file,
      shown: {
        key: nextKey.current++,
        name: cleanFileName(file.name),
        size: file.size,
      },
    }));
    setFiles((current) => [...current, ...added.map(({ shown }) => shown)]);
    await Promise.all(
      added.map(async ({ file, shown }) => {
        const fileId = await upload(file);
        if (removed.current.has(shown.key)) {
          // Removed while it was still on its way.
          if (fileId) removeAttached(fileId).catch(() => {});
          return;
        }
        setFiles((current) =>
          current.map((item) =>
            item.key === shown.key
              ? { ...item, ...(fileId ? { fileId } : { hasFailed: true }) }
              : item,
          ),
        );
      }),
    );
  }

  const isUploading = files.some((file) => !file.fileId && !file.hasFailed);
  const hasFailed = files.some((file) => file.hasFailed);
  return (
    <div className="flex flex-col gap-3">
      <Editor label={label} first={first?.rich ?? []} onFiles={attach}>
        {files.length > 0 && (
          <ul
            aria-label="Attached files"
            className="flex flex-wrap gap-2 border-t border-zinc-200 p-2 text-sm dark:border-zinc-800"
          >
            {files.map(({ key, name, size, fileId, hasFailed: isBad }) => (
              <li
                key={key}
                className={`flex max-w-full items-center gap-2 rounded-lg border pl-3 ${isBad ? "border-red-600 dark:border-red-400" : "border-zinc-300 dark:border-zinc-700"}`}
              >
                {fileId && <input type="hidden" name="files" value={fileId} />}
                <Icon name="attach" />
                <span className="min-w-0 truncate">{name}</span>
                <span className={`shrink-0 ${mutedClass}`}>
                  {isBad
                    ? "Couldn't upload"
                    : fileId
                      ? formatSize(size)
                      : "Uploading…"}
                </span>
                <button
                  type="button"
                  aria-label={`Remove ${name}`}
                  onClick={() => {
                    removed.current.add(key);
                    setFiles(files.filter((file) => file.key !== key));
                    if (fileId) removeAttached(fileId).catch(() => {});
                  }}
                  className="size-9 shrink-0 cursor-pointer rounded-lg hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900"
                >
                  ×
                </button>
              </li>
            ))}
          </ul>
        )}
      </Editor>
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={isPending || !isReady || isUploading || hasFailed}
          className={primaryClass}
        >
          {isPending ? "Sending…" : "Send"}
        </button>
        <button
          type="button"
          aria-describedby={hintId}
          onClick={() => picker.current?.click()}
          className={`flex items-center gap-2 ${secondaryClass}`}
        >
          <Icon name="attach" />
          Attach files
        </button>
        <input
          ref={picker}
          type="file"
          multiple
          hidden
          aria-label="Files to attach"
          onChange={(event) => {
            const chosen = [...(event.target.files ?? [])];
            // So the same file can be chosen again after removing it.
            event.target.value = "";
            if (chosen.length > 0) attach(chosen);
          }}
        />
        <span id={hintId} className={mutedClass}>
          Up to {MAX_ATTACHED} files, {MAX_ATTACHED_MB} MB each
        </span>
      </div>
      {draft.status && !isPending && (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span role="status" className={mutedClass}>
            {statuses[draft.status]}
          </span>
          <button
            type="button"
            onClick={draft.onDiscard}
            className="flex h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900"
          >
            <Icon name="trash" />
            Discard draft
          </button>
        </div>
      )}
      <SaveMessage
        state={
          problem
            ? { message: problem, isError: true }
            : hasFailed
              ? {
                  message:
                    "A file couldn't be uploaded. Remove it, then try again.",
                  isError: true,
                }
              : state
        }
      />
    </div>
  );
}
