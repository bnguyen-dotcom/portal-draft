"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { canSeeStudent, logAccess } from "../../../lib/access";
import { query } from "../../../lib/db";
import {
  checkPhotoExists,
  createPhotoUpload,
  deletePhotoFile,
  studentFolder,
} from "../../../lib/photos";
import { can, requireUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";

// Actions can be called directly, so each one checks permission itself.
async function getEditor(studentId: string) {
  const user = await requireUser();
  const isAllowed =
    can(user, "edit_students") && (await canSeeStudent(user, studentId));
  return isAllowed ? user : null;
}

async function getPhotoId(studentId: string) {
  const { rows } = await query<{ photo_id: string }>(
    "SELECT photo_id FROM public.student_photos WHERE student_uuid = $1",
    [studentId],
  );
  return rows[0]?.photo_id;
}

/** Step 1: returns a short-lived form the browser uses to upload to S3. */
export async function startPhotoUpload(studentId: string) {
  try {
    if (!(await getEditor(studentId))) return null;

    const photoId = randomUUID();
    const { url, fields } = await createPhotoUpload(
      studentFolder(studentId),
      photoId,
    );
    return { photoId, url, fields };
  } catch (error) {
    console.error("Starting a photo upload failed:", (error as Error).name);
    return null;
  }
}

/** Step 2: once the photo is in S3, makes it the student's photo. */
export async function finishPhotoUpload(studentId: string, photoId: string) {
  if (!isUuid(photoId)) return false;

  try {
    const user = await getEditor(studentId);
    if (!user) return false;
    await checkPhotoExists(studentFolder(studentId), photoId);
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
      await deletePhotoFile(studentFolder(studentId), oldPhotoId).catch(
        (error: Error) =>
          console.error("Deleting an old photo failed:", error.name),
      );
    }
    await logAccess(user, "Changed photo", { studentId });
  } catch (error) {
    console.error("Saving a photo failed:", (error as Error).name);
    return false;
  }

  revalidatePath("/dashboard", "layout");
  return true;
}

export async function removePhoto(studentId: string) {
  try {
    const user = await getEditor(studentId);
    if (!user) return false;
    const photoId = await getPhotoId(studentId);
    if (photoId) {
      await deletePhotoFile(studentFolder(studentId), photoId);
      await query(
        `DELETE FROM public.student_photos
         WHERE student_uuid = $1 AND photo_id = $2`,
        [studentId, photoId],
      );
      await logAccess(user, "Removed photo", { studentId });
    }
  } catch (error) {
    console.error("Removing a photo failed:", (error as Error).name);
    return false;
  }

  revalidatePath("/dashboard", "layout");
  return true;
}
