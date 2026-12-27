"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { query } from "../../../lib/db";
import {
  checkPhotoExists,
  createPhotoUpload,
  deletePhotoFile,
} from "../../../lib/photos";
import { requireUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";

async function getPhotoId(studentId: string) {
  const { rows } = await query<{ photo_id: string }>(
    "SELECT photo_id FROM public.student_photos WHERE student_uuid = $1",
    [studentId],
  );
  return rows[0]?.photo_id;
}

/** Step 1: returns a short-lived form the browser uses to upload to S3. */
export async function startPhotoUpload(studentId: string) {
  await requireUser();
  if (!isUuid(studentId)) return null;

  try {
    const { rows } = await query(
      "SELECT 1 FROM public.students WHERE id = $1",
      [studentId],
    );
    if (rows.length === 0) return null;

    const photoId = randomUUID();
    const { url, fields } = await createPhotoUpload(studentId, photoId);
    return { photoId, url, fields };
  } catch (error) {
    console.error("Starting a photo upload failed:", (error as Error).name);
    return null;
  }
}

/** Step 2: once the photo is in S3, makes it the student's photo. */
export async function finishPhotoUpload(studentId: string, photoId: string) {
  const user = await requireUser();
  if (!isUuid(studentId) || !isUuid(photoId)) return false;

  try {
    await checkPhotoExists(studentId, photoId);
    const oldPhotoId = await getPhotoId(studentId);
    await query(
      `INSERT INTO public.student_photos
         (student_uuid, district_id, photo_id, uploaded_by)
       SELECT id, district_id, $2, $3 FROM public.students WHERE id = $1
       ON CONFLICT (student_uuid) DO UPDATE SET photo_id = EXCLUDED.photo_id,
         uploaded_by = EXCLUDED.uploaded_by, uploaded_at = now()`,
      [studentId, photoId, user.username],
    );
    if (oldPhotoId && oldPhotoId !== photoId) {
      // The new photo is already saved, so a leftover file isn't a failure.
      await deletePhotoFile(studentId, oldPhotoId).catch((error: Error) =>
        console.error("Deleting an old photo failed:", error.name),
      );
    }
  } catch (error) {
    console.error("Saving a photo failed:", (error as Error).name);
    return false;
  }

  revalidatePath("/dashboard", "layout");
  return true;
}

export async function removePhoto(studentId: string) {
  await requireUser();
  if (!isUuid(studentId)) return false;

  try {
    const photoId = await getPhotoId(studentId);
    if (photoId) {
      await deletePhotoFile(studentId, photoId);
      await query(
        `DELETE FROM public.student_photos
         WHERE student_uuid = $1 AND photo_id = $2`,
        [studentId, photoId],
      );
    }
  } catch (error) {
    console.error("Removing a photo failed:", (error as Error).name);
    return false;
  }

  revalidatePath("/dashboard", "layout");
  return true;
}
