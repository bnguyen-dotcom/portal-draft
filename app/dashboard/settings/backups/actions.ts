"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { buffer } from "node:stream/consumers";
import { logAccess } from "../../../lib/access";
import {
  BackupError,
  type BackupSummary,
  checkBackup,
  isRestoring,
  restoreBackup,
} from "../../../lib/backup";
import { connect, query } from "../../../lib/db";
import {
  createUpload,
  deleteFile,
  readFile,
  saveFile,
} from "../../../lib/documents";
import { requireUser, type User } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";
import { COPIES_KEPT, streamBackup } from "./data";

const MAX_BACKUP_MB = 500;

/**
 * The file to put back: the one this person uploaded, or the copy from before
 * an earlier restore, by that restore's id.
 */
export type Source = "upload" | { before: string };
type Failed = { error: string };

// One place for each person, so an abandoned upload never piles up.
const uploadKey = (user: User) => `backups/uploads/${user.id}`;
const copyKey = (restoreId: string) => `backups/before/${restoreId}`;
function sourceKey(user: User, source: Source) {
  if (source === "upload") return uploadKey(user);
  if (!isUuid(String(source?.before))) throw new Error("Not a restore's id");
  return copyKey(source.before);
}

// Actions can be called directly, so each one checks this itself.
async function requireMainAdmin() {
  const user = await requireUser();
  if (!user.canBackUp) throw new Error("Not allowed");
  return user;
}

function explain(error: unknown, what: string): Failed {
  if (error instanceof BackupError) return { error: error.message };
  const { code, name } = error as { code?: string; name?: string };
  // The code only: the full error can contain student details.
  console.error(`${what} failed:`, code ?? name ?? "no error code");
  return {
    error:
      code === "55P03"
        ? "The portal is busy right now. Nothing was changed. Please try again in a minute."
        : `${what} didn't work. Nothing was changed. Please try again.`,
  };
}

/** Step 1: returns a short-lived form the browser uses to upload to S3. */
export async function startBackupUpload() {
  const user = await requireMainAdmin();
  return createUpload(uploadKey(user), "application/gzip", MAX_BACKUP_MB);
}

/** Step 2: checks the whole file, and says what putting it back would change. */
export async function readUploadedBackup(
  source: Source,
): Promise<BackupSummary | Failed> {
  const user = await requireMainAdmin();
  let db;
  try {
    const file = await readFile(sourceKey(user, source));
    db = await connect();
    return await checkBackup(db, file);
  } catch (error) {
    return explain(error, "Checking the backup");
  } finally {
    db?.release();
  }
}

/** Forgets an uploaded backup that won't be used. */
export async function cancelBackupUpload() {
  const user = await requireMainAdmin();
  await deleteFile(uploadKey(user)).catch((error: Error) =>
    console.error("Deleting an uploaded backup failed:", error.name),
  );
}

/** Step 3: keeps a copy of the portal as it is now, to undo step 4 with. */
export async function saveCopyBefore(
  backupAt: string,
): Promise<{ restoreId: string } | Failed> {
  const user = await requireMainAdmin();
  try {
    const restoreId = randomUUID();
    await saveFile(copyKey(restoreId), await buffer(await streamBackup()));
    await query(
      `INSERT INTO public.restores (restore_id, backup_at, started_by, has_copy)
       VALUES ($1, $2::timestamptz, $3, true)`,
      [restoreId, backupAt, user.username],
    );
    return { restoreId };
  } catch (error) {
    return explain(error, "Saving a copy of the portal");
  }
}

/** Step 4: replaces the records. It needs the copy from step 3. */
export async function putBackupBack(
  source: Source,
  restoreId: string,
  checksum: string,
  word: string,
): Promise<{ isDone: true } | Failed> {
  const user = await requireMainAdmin();
  if (word !== "RESTORE") return { error: "Type RESTORE to go ahead." };
  let db;
  let detail: string;
  let isBroken = false;
  try {
    const { rows } = await query<{ detail: string }>(
      `SELECT to_char(backup_at AT TIME ZONE 'America/Los_Angeles',
         '"from" YYYY-MM-DD HH24:MI') AS detail
       FROM public.restores WHERE restore_id = $1 AND has_copy
         AND finished_at IS NULL AND started_by = $2`,
      [isUuid(String(restoreId)) ? restoreId : null, user.username],
    );
    if (rows.length === 0) throw new Error("No copy was saved first");
    detail = rows[0].detail;
    const file = await readFile(sourceKey(user, source));
    db = await connect();
    await restoreBackup(db, file, restoreId, checksum);
  } catch (error) {
    isBroken = !(error instanceof BackupError);
    return explain(error, "Putting the backup back");
  } finally {
    db?.release(isBroken);
  }
  await logAccess(user, "Restored backup", { detail });
  // It worked, so a problem with tidying up mustn't look like a failure.
  if (source === "upload") await cancelBackupUpload();
  await removeOldCopies().catch((error: Error) =>
    console.error("Removing old copies failed:", error.name),
  );
  revalidatePath("/dashboard", "layout");
  return { isDone: true };
}

async function removeOldCopies() {
  const { rows } = await query<{ restore_id: string }>(
    `SELECT restore_id FROM (
       SELECT restore_id, finished_at, row_number() OVER (
         PARTITION BY finished_at IS NULL ORDER BY started_at DESC) AS place
       FROM public.restores WHERE has_copy) r
     -- A restore that failed changed nothing, so its copy has no use.
     WHERE finished_at IS NULL OR place > $1`,
    [COPIES_KEPT],
  );
  for (const { restore_id } of rows) {
    await deleteFile(copyKey(restore_id));
    await query(
      "UPDATE public.restores SET has_copy = false WHERE restore_id = $1",
      [restore_id],
    );
  }
}

/** For a browser that lost touch with step 4, which can outlast a request. */
export async function loadRestoreStatus(
  restoreId: string,
): Promise<"done" | "running" | "failed"> {
  await requireMainAdmin();
  // This first: if it ends between the two, the second still sees that.
  const isRunning = await isRestoring();
  const { rows } = await query<{ is_done: boolean }>(
    `SELECT finished_at IS NOT NULL AS is_done FROM public.restores
     WHERE restore_id = $1`,
    [isUuid(String(restoreId)) ? restoreId : null],
  );
  if (rows[0]?.is_done) return "done";
  return isRunning ? "running" : "failed";
}
