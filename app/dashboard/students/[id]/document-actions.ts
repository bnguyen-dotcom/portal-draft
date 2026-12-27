"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { query } from "../../../lib/db";
import { createUpload, deleteFile, getUploadedFile } from "../../../lib/documents";
import { getUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";

// Actions can be called directly, so each one checks the session itself.
async function requireUser() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

/** Step 1: returns a short-lived form the browser uses to upload to S3. */
export async function startUpload(studentId: string, contentType: string) {
  await requireUser();
  if (!isUuid(studentId)) return null;

  try {
    const { rows } = await query(
      "SELECT 1 FROM public.students WHERE id = $1",
      [studentId],
    );
    if (rows.length === 0) return null;

    const documentId = randomUUID();
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(contentType)
      ? contentType
      : "application/octet-stream";
    const { url, fields } = await createUpload(studentId, documentId, type);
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
  const user = await requireUser();
  if (!isUuid(studentId) || !isUuid(documentId)) return false;

  const name =
    String(fileName)
      .replace(/[\p{Cc}\p{Cf}/\\]/gu, "")
      .trim()
      .slice(-200) || "document";
  try {
    const file = await getUploadedFile(studentId, documentId);
    const { rows } = await query(
      `INSERT INTO public.student_documents (document_id, district_id,
         student_uuid, file_name, content_type, size_bytes, uploaded_by)
       SELECT $1, district_id, id, $3, $4, $5, $6
       FROM public.students WHERE id = $2 RETURNING document_id`,
      [documentId, studentId, name, file.contentType, file.size, user.username],
    );
    if (rows.length === 0) return false;
  } catch (error) {
    console.error("Finishing an upload failed:", (error as Error).name);
    return false;
  }

  revalidatePath(`/dashboard/students/${studentId}`);
  return true;
}

export async function deleteDocument(documentId: string) {
  await requireUser();
  if (!isUuid(documentId)) return false;

  let studentId: string;
  try {
    const { rows } = await query<{ student_uuid: string }>(
      "SELECT student_uuid FROM public.student_documents WHERE document_id = $1",
      [documentId],
    );
    if (rows.length === 0) return false;
    studentId = rows[0].student_uuid;

    // The file goes first: if that fails, it stays listed and can be retried.
    await deleteFile(studentId, documentId);
    await query(
      "DELETE FROM public.student_documents WHERE document_id = $1",
      [documentId],
    );
  } catch (error) {
    console.error("Deleting a document failed:", (error as Error).name);
    return false;
  }

  revalidatePath(`/dashboard/students/${studentId}`);
  return true;
}
