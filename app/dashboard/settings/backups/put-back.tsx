"use client";

import { useRouter } from "next/navigation";
import { type ChangeEvent, useState } from "react";
import type { BackupSummary } from "../../../lib/backup";
import {
  inputClass,
  linkClass,
  mutedClass,
  primaryClass,
  secondaryClass,
} from "../../grades/styles";
import { postToStorage } from "../../students/[id]/post-to-storage";
import {
  cancelBackupUpload,
  loadRestoreStatus,
  putBackupBack,
  readUploadedBackup,
  saveCopyBefore,
  type Source,
  startBackupUpload,
} from "./actions";

type Copy = { restoreId: string; startedAt: string };
type Ready = { source: Source; summary: BackupSummary };

const FAILED = "That didn't work. Nothing was changed. Please try again.";

const formatTime = (time: string) =>
  new Date(time).toLocaleString("en-US", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Los_Angeles",
  });

/** Such as "Student classes" for student_classes. */
const formatTable = (name: string) =>
  name.charAt(0).toUpperCase() + name.slice(1).replaceAll("_", " ");

const wait = (time: number) =>
  new Promise((resolve) => setTimeout(resolve, time));

/** Waits for a restore that took longer than one request may. */
async function waitForRestore(restoreId: string) {
  let misses = 0;
  while (misses < 10) {
    await wait(3000);
    const status = await loadRestoreStatus(restoreId).catch(() => null);
    if (status === "done" || status === "failed") return status;
    misses = status === null ? misses + 1 : 0;
  }
  return null;
}

function Differences({ tables }: { tables: BackupSummary["tables"] }) {
  const changed = tables.filter(({ saved, now }) => saved !== now);
  if (changed.length === 0) {
    return (
      <p className="mb-4">
        The backup has as many records of each kind as the portal does now.
        Records that were edited since will still go back to how they were.
      </p>
    );
  }
  return (
    <div className="mb-4 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <caption className="mb-2 text-left">
          These have a different number of records. Others may have been edited.
        </caption>
        <thead>
          <tr className="border-b border-zinc-300 dark:border-zinc-700">
            <th className="py-2 pr-4">Records</th>
            <th className="py-2 pr-4 text-right">Now</th>
            <th className="py-2 text-right">After</th>
          </tr>
        </thead>
        <tbody>
          {changed.map(({ name, saved, now }) => (
            <tr
              key={name}
              className="border-b border-zinc-200 dark:border-zinc-800"
            >
              <td className="py-2 pr-4">{formatTable(name)}</td>
              <td className="py-2 pr-4 text-right tabular-nums">
                {now.toLocaleString("en-US")}
              </td>
              <td className="py-2 text-right tabular-nums">
                {saved.toLocaleString("en-US")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Uploads a backup, shows what it would change, then puts it back. */
export default function PutBack({ copies }: { copies: Copy[] }) {
  const router = useRouter();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState<Ready | null>(null);
  const [word, setWord] = useState("");
  const isBusy = progress !== "";

  /** Runs some steps, and shows what went wrong if they fail. */
  async function run(steps: () => Promise<string | void>) {
    setError("");
    setMessage("");
    const problem = await steps().catch(() => FAILED);
    setProgress("");
    if (problem) setError(problem);
  }

  async function check(source: Source) {
    setProgress("Checking the backup…");
    const summary = await readUploadedBackup(source);
    if ("error" in summary) return summary.error;
    setWord("");
    setReady({ source, summary });
  }

  function handleFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setReady(null);
    void run(async () => {
      setProgress(`Uploading ${file.name}…`);
      const upload = await startBackupUpload();
      const isSent = await postToStorage(upload, file);
      input.value = ""; // Lets the same file be chosen again.
      if (!isSent) return "The file couldn't be uploaded. Nothing was changed.";
      return check("upload");
    });
  }

  const putBack = ({ source, summary }: Ready) =>
    run(async () => {
      setProgress("Saving a copy of the portal as it is now…");
      const copy = await saveCopyBefore(summary.at);
      if ("error" in copy) return copy.error;

      setProgress("Putting the backup back. Keep this page open…");
      const { restoreId } = copy;
      const result = await putBackupBack(
        source,
        restoreId,
        summary.checksum,
        word,
      ).catch(() => null);
      if (result && "error" in result) return result.error;
      if (!result) {
        const status = await waitForRestore(restoreId);
        if (status === "failed") return FAILED;
        if (!status) {
          return "We lost touch with the portal. Reload this page, and see the list below to find out if the backup went back.";
        }
      }
      setReady(null);
      setMessage(
        `Done. The portal is back to how it was on ${formatTime(summary.at)}.`,
      );
      router.refresh();
    });

  return (
    <>
      <label htmlFor="backup" className="mb-1.5 block text-sm font-medium">
        Choose a backup file
      </label>
      <input
        id="backup"
        type="file"
        accept=".gz,application/gzip"
        disabled={isBusy}
        onChange={handleFile}
        aria-describedby="backup-hint"
        className="block w-full text-sm file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:font-medium file:text-white hover:file:bg-blue-700 disabled:opacity-60"
      />
      <p id="backup-hint" className={`mt-1.5 ${mutedClass}`}>
        A file named portal-backup-….json.gz. Choosing it only checks it:
        nothing changes until you confirm.
      </p>
      <p aria-live="polite" className="mt-3 text-sm">
        {progress}
        {message && (
          <span className="text-green-700 dark:text-green-400">{message}</span>
        )}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}

      {ready && (
        <form
          className="mt-4 rounded-lg border border-red-300 p-4 dark:border-red-900"
          onSubmit={(event) => {
            event.preventDefault();
            void putBack(ready);
          }}
        >
          <h3 className="mb-2 font-semibold">
            Go back to {formatTime(ready.summary.at)}?
          </h3>
          <p className="mb-4">
            Everything entered or changed since then is replaced, for every
            school. Check guardians too: if someone&apos;s access to records was
            turned off since then, it comes back on.
          </p>
          <Differences tables={ready.summary.tables} />
          <label htmlFor="word" className="mb-1.5 block text-sm font-medium">
            Type RESTORE to go ahead
          </label>
          <input
            id="word"
            value={word}
            onChange={(event) => setWord(event.target.value)}
            autoComplete="off"
            disabled={isBusy}
            className={`max-w-xs ${inputClass}`}
          />
          <div className="mt-4 flex flex-wrap gap-3">
            <button
              type="submit"
              disabled={isBusy || word !== "RESTORE"}
              className={primaryClass}
            >
              Replace the records
            </button>
            <button
              type="button"
              disabled={isBusy}
              className={secondaryClass}
              onClick={() => {
                if (ready.source === "upload") void cancelBackupUpload();
                setReady(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {copies.length > 0 && (
        <div className="mt-6">
          <h3 className="mb-1 font-semibold">Undo</h3>
          <p className={`mb-2 ${mutedClass}`}>
            The portal keeps a copy from just before each of the last few times.
          </p>
          <ul className="space-y-1 text-sm">
            {copies.map(({ restoreId, startedAt }) => (
              <li key={restoreId}>
                <button
                  type="button"
                  disabled={isBusy}
                  className={`cursor-pointer disabled:opacity-60 ${linkClass}`}
                  onClick={() => {
                    setReady(null);
                    void run(() => check({ before: restoreId }));
                  }}
                >
                  Go back to just before {startedAt}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
