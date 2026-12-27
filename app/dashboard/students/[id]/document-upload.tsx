"use client";

import { useState, type ChangeEvent } from "react";
import { finishUpload, startUpload } from "./document-actions";

async function uploadFile(studentId: string, file: File) {
  const upload = await startUpload(studentId, file.type);
  if (!upload) return false;

  const body = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) {
    body.append(name, value);
  }
  body.append("file", file); // S3 ignores any field after the file.
  const response = await fetch(upload.url, { method: "POST", body });
  if (!response.ok) return false;

  return finishUpload(studentId, upload.documentId, file.name);
}

export default function DocumentUpload({
  studentId,
  maxMegabytes,
}: {
  studentId: string;
  maxMegabytes: number;
}) {
  const [progress, setProgress] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const files = Array.from(input.files ?? []);
    const failed: string[] = [];
    setErrors([]);

    for (const file of files) {
      if (file.size === 0) {
        failed.push(`${file.name} is empty.`);
      } else if (file.size > maxMegabytes * 1024 * 1024) {
        failed.push(`${file.name} is larger than ${maxMegabytes} MB.`);
      } else {
        setProgress(`Uploading ${file.name}…`);
        const saved = await uploadFile(studentId, file).catch(() => false);
        if (!saved) failed.push(`${file.name} couldn't be uploaded.`);
      }
    }

    input.value = ""; // Lets the same file be chosen again.
    setProgress("");
    setErrors(failed);
  }

  return (
    <div className="mt-6">
      <label htmlFor="documents" className="mb-1.5 block text-sm font-medium">
        Add documents
      </label>
      <input
        id="documents"
        type="file"
        multiple
        disabled={progress !== ""}
        onChange={handleChange}
        aria-describedby="documents-hint"
        className="block w-full text-sm file:mr-4 file:h-10 file:cursor-pointer file:rounded-lg file:border-0 file:bg-blue-600 file:px-4 file:font-medium file:text-white hover:file:bg-blue-700 disabled:opacity-60"
      />
      <p
        id="documents-hint"
        className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400"
      >
        PDF, JPEG or any other file, up to {maxMegabytes} MB each
      </p>
      <div aria-live="polite" className="mt-2 text-sm">
        {progress}
        {errors.map((error) => (
          <p key={error} className="text-red-600 dark:text-red-400">
            {error}
          </p>
        ))}
      </div>
    </div>
  );
}
