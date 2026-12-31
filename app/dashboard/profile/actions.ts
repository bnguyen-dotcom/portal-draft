"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { query } from "../../lib/db";
import {
  checkPhotoExists,
  createPhotoUpload,
  deletePhotoFile,
  userFolder,
} from "../../lib/photos";
import { requireUser } from "../../lib/session";
import { isUuid } from "../../lib/uuid";

// These only ever change the signed-in person's own picture.

/** Step 1: returns a short-lived form the browser uses to upload to S3. */
export async function startOwnPhoto() {
  const user = await requireUser();
  try {
    const photoId = randomUUID();
    const { url, fields } = await createPhotoUpload(
      userFolder(user.id),
      photoId,
    );
    return { photoId, url, fields };
  } catch (error) {
    console.error("Starting an own photo failed:", (error as Error).name);
    return null;
  }
}

/** Saves the new picture, or none, and deletes the old file. */
async function replacePhoto(userId: string, photoId: string | null) {
  const { rows } = await query<{ old: string | null }>(
    `UPDATE public.portal_users u SET photo_id = $2::uuid
     FROM (SELECT photo_id AS old FROM public.portal_users
       WHERE user_id = $1 FOR UPDATE) before
     WHERE u.user_id = $1 RETURNING before.old`,
    [userId, photoId],
  );
  const old = rows[0]?.old;
  if (old && old !== photoId) {
    // The change is already saved, so a leftover file isn't a failure.
    await deletePhotoFile(userFolder(userId), old).catch((error: Error) =>
      console.error("Deleting an old photo failed:", error.name),
    );
  }
}

/** Step 2: once the picture is in S3, makes it theirs. */
export async function finishOwnPhoto(photoId: string) {
  const user = await requireUser();
  if (!isUuid(photoId)) return false;
  try {
    await checkPhotoExists(userFolder(user.id), photoId);
    await replacePhoto(user.id, photoId);
  } catch (error) {
    console.error("Saving an own photo failed:", (error as Error).name);
    return false;
  }
  revalidatePath("/dashboard", "layout");
  return true;
}

export async function removeOwnPhoto() {
  const user = await requireUser();
  try {
    await replacePhoto(user.id, null);
  } catch (error) {
    console.error("Removing an own photo failed:", (error as Error).name);
    return false;
  }
  revalidatePath("/dashboard", "layout");
  return true;
}
