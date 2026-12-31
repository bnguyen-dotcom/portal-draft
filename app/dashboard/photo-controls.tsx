"use client";

import { useState, type ChangeEvent } from "react";
import { postToStorage } from "./students/[id]/post-to-storage";
import { resizePhoto } from "./students/[id]/resize-photo";

/** The server's part, which decides whose photo it is. */
type Actions = {
  start: () => Promise<{
    photoId: string;
    url: string;
    fields: Record<string, string>;
  } | null>;
  finish: (photoId: string) => Promise<boolean>;
  remove: () => Promise<boolean>;
};

const OPEN_ERROR = "That picture couldn't be opened. Try a JPEG or PNG.";
const SAVE_ERROR = "The photo couldn't be saved. Please try again.";

async function savePhoto({ start, finish }: Actions, file: File) {
  const photo = await resizePhoto(file).catch(() => null);
  if (!photo) return OPEN_ERROR;

  const upload = await start();
  if (!upload || !(await postToStorage(upload, photo))) return SAVE_ERROR;
  return (await finish(upload.photoId)) ? "" : SAVE_ERROR;
}

export default function PhotoControls({
  hasPhoto,
  ...actions
}: Actions & { hasPhoto: boolean }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const busy = status !== "";

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setError("");
    setStatus("Saving photo…");
    setError(await savePhoto(actions, file).catch(() => SAVE_ERROR));
    setStatus("");
    input.value = ""; // Lets the same picture be chosen again.
  }

  async function handleRemove() {
    if (!window.confirm("Remove this photo?")) return;
    setError("");
    setStatus("Removing photo…");
    const removed = await actions.remove().catch(() => false);
    setError(removed ? "" : "The photo couldn't be removed. Please try again.");
    setStatus("");
  }

  return (
    <div className="mt-2 text-sm">
      <div className="flex gap-4">
        <label className="cursor-pointer font-medium text-blue-600 focus-within:outline-2 focus-within:outline-blue-600 hover:underline has-disabled:cursor-default has-disabled:opacity-60 dark:text-blue-400">
          {hasPhoto ? "Change photo" : "Add photo"}
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={handleChange}
            className="sr-only"
          />
        </label>
        {hasPhoto && (
          <button
            type="button"
            onClick={handleRemove}
            disabled={busy}
            className="cursor-pointer font-medium text-red-600 hover:underline disabled:cursor-default disabled:opacity-60 dark:text-red-400"
          >
            Remove photo
          </button>
        )}
      </div>
      <p aria-live="polite" className="mt-1">
        {status}
        {error && (
          <span className="text-red-600 dark:text-red-400">{error}</span>
        )}
      </p>
    </div>
  );
}
