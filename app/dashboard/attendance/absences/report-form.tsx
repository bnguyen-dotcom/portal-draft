"use client";

import { type SubmitEvent, useRef, useState, useTransition } from "react";
import { checkFiles } from "../../assignments/upload";
import { inputClass, mutedClass, primaryClass } from "../../grades/styles";
import { postToStorage } from "../../students/[id]/post-to-storage";
import { reportAbsence, type Result, startNote } from "./actions";
import {
  hasArriving,
  hasLeaving,
  MAX_NOTE,
  MAX_NOTE_MB,
  MAX_NOTES,
  type Part,
  parts,
  reasons,
} from "./rules";

const labelClass = "flex min-w-0 flex-col gap-1 text-sm font-medium";

/** A parent tells the office that a student will be, or was, absent. */
export default function ReportForm({
  studentId,
  today,
  earliest,
  latest,
}: {
  studentId: string;
  today: string;
  earliest: string;
  latest: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [part, setPart] = useState<Part>("all_day");
  const [first, setFirst] = useState(today);
  const [progress, setProgress] = useState("");
  const [state, setState] = useState<Result>(null);
  const [isPending, startTransition] = useTransition();

  async function send(formData: FormData): Promise<Result> {
    const files = formData
      .getAll("files")
      .filter((file): file is File => file instanceof File && file.name !== "");
    formData.delete("files"); // They go straight to storage instead.
    const problem = checkFiles(files, MAX_NOTES, MAX_NOTE_MB);
    if (problem) return { message: problem, isError: true };
    const sent = [];
    for (const file of files) {
      setProgress(`Uploading ${file.name}…`);
      const place = await startNote(file.type);
      if (!place || !(await postToStorage(place, file))) {
        return {
          message: `${file.name} couldn't be uploaded, so nothing was sent. Please try again.`,
          isError: true,
        };
      }
      sent.push({ fileId: place.fileId, name: file.name });
    }
    setProgress("Sending…");
    return reportAbsence(studentId, sent, formData);
  }

  function submit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    setState(null);
    startTransition(async () => {
      const result = await send(formData).catch((): Result => ({
        message: "Couldn't send this. Please try again.",
        isError: true,
      }));
      setProgress("");
      setState(result);
      if (result && !result.isError) {
        form.current?.reset();
        setPart("all_day");
        setFirst(today);
      }
    });
  }

  return (
    <form ref={form} onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-4">
        <label className={labelClass}>
          How long
          <select
            name="part"
            value={part}
            onChange={(event) => setPart(event.target.value as Part)}
            className={inputClass}
          >
            {Object.entries(parts).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={labelClass}>
          {part === "all_day" ? "First day" : "Day"}
          <input
            type="date"
            name="first_day"
            required
            min={earliest}
            max={latest}
            value={first}
            onChange={(event) => setFirst(event.target.value)}
            className={inputClass}
          />
        </label>
        {part === "all_day" && (
          <label className={labelClass}>
            Last day, if it&apos;s more than one
            <input
              type="date"
              name="last_day"
              min={first || earliest}
              max={latest}
              className={inputClass}
            />
          </label>
        )}
        {hasLeaving(part) && (
          <label className={labelClass}>
            Leaves at
            <input
              type="time"
              name="leaves_at"
              required
              className={inputClass}
            />
          </label>
        )}
        {hasArriving(part) && (
          <label className={labelClass}>
            {part === "late" ? "Arrives at" : "Comes back at"}
            <input
              type="time"
              name="arrives_at"
              required
              className={inputClass}
            />
          </label>
        )}
        <label className={labelClass}>
          Reason
          <select name="reason" required defaultValue="" className={inputClass}>
            <option value="">Choose a reason</option>
            {Object.entries(reasons).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <label className={labelClass}>
        Note for the office (optional)
        <textarea
          name="note"
          rows={3}
          maxLength={MAX_NOTE}
          className={`${inputClass} h-auto w-full py-2`}
        />
      </label>
      <label className={labelClass}>
        Doctor&apos;s note or other file (optional)
        <input
          type="file"
          name="files"
          multiple
          className="block w-full text-sm font-normal file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:font-medium file:text-white hover:file:bg-blue-700"
        />
        <span className={`font-normal ${mutedClass}`}>
          A photo or PDF, up to {MAX_NOTES} files of {MAX_NOTE_MB} MB. Only you
          and the school office can open them.
        </span>
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? progress || "Sending…" : "Send to the office"}
        </button>
        <p
          role="status"
          className={`text-sm ${state?.isError ? "text-red-600 dark:text-red-400" : ""}`}
        >
          {state?.message}
        </p>
      </div>
    </form>
  );
}
