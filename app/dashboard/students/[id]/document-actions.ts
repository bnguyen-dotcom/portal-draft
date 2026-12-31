"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { canSeeStudent, logAccess } from "../../../lib/access";
import { query } from "../../../lib/db";
import {
  createUpload,
  deleteFile,
  documentKey,
  getUploadedFile,
} from "../../../lib/documents";
import { can, requireUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";

// Actions can be called directly, so each one checks permission itself.
async function getEditor(studentId: string) {
  const user = await requireUser();
  const isAllowed =
    can(user, "edit_documents") && (await canSeeStudent(user, studentId));
  return isAllowed ? user : null;
}

/** Step 1: returns a short-lived form the browser uses to upload to S3. */
export async function startUpload(studentId: string, contentType: string) {
  try {
    if (!(await getEditor(studentId))) return null;

    const documentId = randomUUID();
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(contentType)
      ? contentType
      : "application/octet-stream";
    const { url, fields } = await createUpload(
      documentKey(studentId, documentId),
      type,
    );
    return { documentId, url, fields };
  } catch (error) {
    console.error("Starting an upload failed:", (error as Error).name);
    return null;
  }
}

/** Step 2: once the file is in S3, attaches it to the student. */
export async function finishUpload(
  studentId: string,
  documentId: string,
  fileName: string,
) {
  if (!isUuid(documentId)) return false;

  const name =
    String(fileName)
      .replace(/[\p{Cc}\p{Cf}/\\]/gu, "")
      .trim()
      .slice(-200) || "document";
  try {
    const user = await getEditor(studentId);
    if (!user) return false;
    const file = await getUploadedFile(documentKey(studentId, documentId));
    const { rows } = await query(
      `INSERT INTO public.student_documents (document_id, district_id,
         student_uuid, file_name, content_type, size_bytes, uploaded_by)
       SELECT $1, district_id, id, $3, $4, $5, $6
       FROM public.students WHERE id = $2 RETURNING document_id`,
      [documentId, studentId, name, file.contentType, file.size, user.username],
    );
    if (rows.length === 0) return false;
    await logAccess(user, "Uploaded document", { studentId, detail: name });
  } catch (error) {
    console.error("Finishing an upload failed:", (error as Error).name);
    return false;
  }

  revalidatePath(`/dashboard/students/${studentId}/profile`);
  return true;
}

export async function deleteDocument(documentId: string) {
  if (!isUuid(documentId)) return false;

  let studentId: string;
  try {
    const { rows } = await query<{ student_uuid: string; file_name: string }>(
      "SELECT student_uuid, file_name FROM public.student_documents WHERE document_id = $1",
      [documentId],
    );
    if (rows.length === 0) return false;
    studentId = rows[0].student_uuid;
    const user = await getEditor(studentId);
    if (!user) return false;

    // The file goes first: if that fails, it stays listed and can be retried.
    await deleteFile(documentKey(studentId, documentId));
    await query("DELETE FROM public.student_documents WHERE document_id = $1", [
      documentId,
    ]);
    await logAccess(user, "Deleted document", {
      studentId,
      detail: rows[0].file_name,
    });
  } catch (error) {
    console.error("Deleting a document failed:", (error as Error).name);
    return false;
  }

  revalidatePath(`/dashboard/students/${studentId}/profile`);
  return true;
}
