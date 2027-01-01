"use server";

import { randomUUID } from "node:crypto";
import { query } from "../../lib/db";
import {
  createUpload,
  deleteFile,
  getUploadedFile,
  messageFileKey,
} from "../../lib/documents";
import { can, getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import { cleanFileName } from "../assignments/rules";
import { MAX_ATTACHED_MB } from "./file-limits";

/** Files someone attached but hasn't sent yet. */
const MAX_UNSENT = 50;

const logError = (what: string, error: unknown) =>
  console.error(
    `${what} failed:`,
    (error as { code?: string }).code ?? (error as Error).name,
  );

// Actions can be called directly, so each one checks who is calling.
async function getSender() {
  const user = await getUser();
  return user && can(user, "messages") ? user : null;
}

/** Takes away files that were never sent. Sent ones can't be removed. */
async function removeUnsent(user: User, which: string, value: string) {
  const { rows } = await query<{ file_id: string }>(
    `DELETE FROM public.message_files
     WHERE uploaded_by = $1 AND message_id IS NULL AND ${which}
     RETURNING file_id`,
    [user.id, value],
  );
  await Promise.all(
    rows.map(({ file_id }) => deleteFile(messageFileKey(user.id, file_id))),
  );
}

/** Step 1: gives the browser a place to send the file to. */
export async function startAttaching(contentType: string) {
  const user = await getSender();
  if (!user) return null;
  try {
    await removeUnsent(
      user,
      "uploaded_at < now() - $2::interval",
      "2 days",
    ).catch((error) => logError("Removing unsent files", error));
    const { rows } = await query<{ count: number }>(
      `SELECT count(*)::int AS count FROM public.message_files
       WHERE uploaded_by = $1 AND message_id IS NULL`,
      [user.id],
    );
    if (rows[0].count >= MAX_UNSENT) return null;
    const fileId = randomUUID();
    const upload = await createUpload(
      messageFileKey(user.id, fileId),
      String(contentType || "application/octet-stream").slice(0, 200),
      MAX_ATTACHED_MB,
    );
    return { fileId, ...upload };
  } catch (error) {
    logError("Starting to attach a file", error);
    return null;
  }
}

/** Step 2: keeps the file for the message that's being written. */
export async function finishAttaching(fileId: string, fileName: string) {
  const user = await getSender();
  if (!user || !isUuid(String(fileId))) return false;
  try {
    const { size, contentType } = await getUploadedFile(
      messageFileKey(user.id, fileId),
    );
    await query(
      `INSERT INTO public.message_files
         (file_id, uploaded_by, file_name, content_type, size_bytes)
       VALUES ($1, $2, $3, $4, $5)`,
      [fileId, user.id, cleanFileName(String(fileName)), contentType, size],
    );
    return true;
  } catch (error) {
    logError("Attaching a file", error);
    return false;
  }
}

/** Takes a file off a message that hasn't been sent. */
export async function removeAttached(fileId: string) {
  const user = await getSender();
  if (!user || !isUuid(String(fileId))) return;
  await removeUnsent(user, "file_id = $2::uuid", fileId).catch((error) =>
    logError("Removing an attached file", error),
  );
}
