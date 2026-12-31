"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canSeeStudent, logAccess } from "../../lib/access";
import { query } from "../../lib/db";
import {
  assignmentKey,
  createUpload,
  deleteFile,
  getUploadedFile,
} from "../../lib/documents";
import { today } from "../../lib/school-calendar";
import { can, getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import type { SaveState } from "../grades/actions";
import { canPlan, isId, loadClass } from "../grades/data";
import type { Term } from "../grades/rules";
import { canHandIn } from "./data";
import { cleanFileName, MAX_FILES } from "./rules";

const failed = (message: string): SaveState => ({ message, isError: true });
const saved = (message: string): SaveState => ({ message, isError: false });
const COULD_NOT_SAVE = "Couldn't save. Please try again.";
const CLOSED =
  "This can't be changed any more. It may have been graded, or the term has closed. Ask your teacher.";

const logError = (what: string, error: unknown) =>
  console.error(
    `${what} failed:`,
    (error as { code?: string }).code ?? (error as Error).name,
  );

// Actions can be called directly, so each one checks who is calling.
async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

/** The assignment, if this person teaches it and its term hasn't closed. */
async function loadOwn(user: User, assignmentId: string) {
  if (!isId(assignmentId) || !can(user, "enter_grades")) return null;
  const { rows } = await query<{ class_id: string; term: Term; title: string }>(
    "SELECT class_id, term, title FROM public.assignments WHERE assignment_id = $1",
    [assignmentId],
  );
  if (rows.length === 0) return null;
  const item = await loadClass(user, rows[0].class_id);
  return item && canPlan(item, rows[0].term) ? rows[0] : null;
}

/** Only students hand in work, and only their own. */
const isOwnWork = async (user: User, studentId: string) =>
  user.group === "student" &&
  can(user, "grades") &&
  (await canSeeStudent(user, studentId));

/**
 * Step 1 of adding a file: returns a short-lived form the browser uses to
 * upload it to S3. Without a student, it's the teacher's own file.
 */
export async function startFile(
  assignmentId: string,
  studentId: string | null,
  contentType: string,
) {
  const user = await requireSignedIn();
  try {
    if (!isId(assignmentId)) return null;
    if (studentId === null) {
      if (!(await loadOwn(user, assignmentId))) return null;
    } else {
      if (!(await isOwnWork(user, studentId))) return null;
      const { rows } = await query<{ ok: boolean }>(
        `SELECT ${canHandIn} AS ok`,
        [assignmentId, studentId, today()],
      );
      if (!rows[0].ok) return null;
    }
    const fileId = randomUUID();
    const type = /^[\w.+-]+\/[\w.+-]+$/.test(contentType)
      ? contentType
      : "application/octet-stream";
    const { url, fields } = await createUpload(
      assignmentKey(assignmentId, studentId, fileId),
      type,
    );
    return { fileId, url, fields };
  } catch (error) {
    logError("Starting an assignment upload", error);
    return null;
  }
}

/** Step 2 for a teacher: adds an uploaded file to the assignment. */
export async function addMaterial(
  assignmentId: string,
  fileId: string,
  fileName: string,
) {
  const user = await requireSignedIn();
  if (!isUuid(fileId)) return false;
  const name = cleanFileName(String(fileName));
  try {
    const assignment = await loadOwn(user, assignmentId);
    if (!assignment) return false;
    const file = await getUploadedFile(
      assignmentKey(assignmentId, null, fileId),
    );
    const { rows } = await query(
      `INSERT INTO public.assignment_files (file_id, assignment_id, file_name,
         content_type, size_bytes, uploaded_by)
       SELECT $1::uuid, $2::bigint, $3, $4, $5::bigint, $6
       WHERE (SELECT count(*) FROM public.assignment_files
         WHERE assignment_id = $2::bigint AND student_uuid IS NULL) < $7
       RETURNING file_id`,
      [
        fileId,
        assignmentId,
        name,
        file.contentType,
        file.size,
        user.username,
        MAX_FILES,
      ],
    );
    if (rows.length === 0) return false;
    await logAccess(user, "Added assignment file", {
      detail: `${assignment.title}: ${name}`,
    });
  } catch (error) {
    logError("Adding an assignment file", error);
    return false;
  }
  revalidatePath("/dashboard", "layout");
  return true;
}

/** Takes one of the teacher's files off an assignment. */
export async function removeMaterial(
  assignmentId: string,
  fileId: string,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isUuid(fileId)) return failed("That request isn't valid.");
  try {
    const assignment = await loadOwn(user, assignmentId);
    if (!assignment) return failed("You can't change this assignment.");
    const { rows } = await query<{ file_name: string }>(
      `SELECT file_name FROM public.assignment_files
       WHERE file_id = $1 AND assignment_id = $2 AND student_uuid IS NULL`,
      [fileId, assignmentId],
    );
    if (rows.length > 0) {
      // The file goes first: if that fails, it stays listed and can be retried.
      await deleteFile(assignmentKey(assignmentId, null, fileId));
      await query(
        `DELETE FROM public.assignment_files
         WHERE file_id = $1 AND student_uuid IS NULL`,
        [fileId],
      );
      await logAccess(user, "Removed assignment file", {
        detail: `${assignment.title}: ${rows[0].file_name}`,
      });
    }
  } catch (error) {
    logError("Removing an assignment file", error);
    return failed("Couldn't remove it. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return saved("Removed.");
}

type NewFile = { fileId: string; name: string };
const isFileList = (files: unknown): files is NewFile[] =>
  Array.isArray(files) &&
  files.length <= MAX_FILES &&
  files.every(
    (file) => isUuid(String(file?.fileId)) && typeof file.name === "string",
  );

/**
 * Hands an assignment in, with files that are already uploaded. Work done on
 * another site has none. Handing in more adds to what's there.
 */
export async function handIn(
  assignmentId: string,
  studentId: string,
  files: NewFile[],
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isId(String(assignmentId)) || !isFileList(files)) {
    return failed("That request isn't valid.");
  }
  try {
    if (!(await isOwnWork(user, studentId))) {
      return failed("Only the student can hand this in.");
    }
    const input = await Promise.all(
      files.map(async ({ fileId, name }) => {
        const file = await getUploadedFile(
          assignmentKey(assignmentId, studentId, fileId),
        );
        return {
          id: fileId,
          name: cleanFileName(name),
          type: file.contentType,
          size: file.size,
        };
      }),
    );
    // One statement, so the work and its files are saved together or not at all.
    const { rows } = await query<{ title: string }>(
      `WITH input AS (
         SELECT * FROM jsonb_to_recordset($5::jsonb)
           AS x(id uuid, name text, type text, size bigint)
       ), target AS (
         SELECT a.assignment_id, a.title FROM public.assignments a
         WHERE a.assignment_id = $1::bigint AND ${canHandIn}
           AND CASE a.hand_in
             WHEN 'upload' THEN EXISTS (SELECT 1 FROM input)
             WHEN 'online' THEN NOT EXISTS (SELECT 1 FROM input)
             ELSE FALSE END
           AND (SELECT count(*) FROM input) + (
             SELECT count(*) FROM public.assignment_files f
             WHERE f.assignment_id = $1::bigint AND f.student_uuid = $2::uuid
           ) <= $6
       ), submission AS (
         INSERT INTO public.assignment_submissions
           (assignment_id, student_uuid, submitted_by)
         SELECT assignment_id, $2::uuid, $4 FROM target
         ON CONFLICT (assignment_id, student_uuid)
           DO UPDATE SET submitted_at = now(), submitted_by = $4
         RETURNING assignment_id, student_uuid
       ), added AS (
         INSERT INTO public.assignment_files (file_id, assignment_id,
           student_uuid, file_name, content_type, size_bytes, uploaded_by)
         SELECT i.id, b.assignment_id, b.student_uuid, i.name, i.type, i.size, $4
         FROM input i, submission b
       )
       SELECT title FROM target`,
      [
        assignmentId,
        studentId,
        today(),
        user.username,
        JSON.stringify(input),
        MAX_FILES,
      ],
    );
    if (rows.length === 0) return failed(CLOSED);
    await logAccess(user, "Handed in assignment", {
      studentId,
      detail: rows[0].title,
    });
  } catch (error) {
    logError("Handing in an assignment", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved("Handed in.");
}

/**
 * Takes back one file or, without one, the whole assignment. Taking back the
 * last file takes back the assignment.
 */
export async function takeBack(
  assignmentId: string,
  studentId: string,
  fileId: string | null,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isId(String(assignmentId)) || (fileId !== null && !isUuid(fileId))) {
    return failed("That request isn't valid.");
  }
  try {
    if (!(await isOwnWork(user, studentId))) {
      return failed("Only the student can change this.");
    }
    const { rows } = await query<{ title: string; removed: string[] }>(
      `WITH target AS (
         SELECT a.assignment_id, a.title FROM public.assignments a
         WHERE a.assignment_id = $1::bigint AND ${canHandIn}
           AND EXISTS (SELECT 1 FROM public.assignment_submissions b
             WHERE b.assignment_id = $1::bigint AND b.student_uuid = $2::uuid)
       ), gone AS (
         SELECT f.file_id FROM public.assignment_files f, target t
         WHERE f.assignment_id = t.assignment_id AND f.student_uuid = $2::uuid
           AND ($4::uuid IS NULL OR f.file_id = $4::uuid)
       ), files AS (
         DELETE FROM public.assignment_files f USING gone
         WHERE f.file_id = gone.file_id
       ), submission AS (
         DELETE FROM public.assignment_submissions b USING target t
         WHERE b.assignment_id = t.assignment_id AND b.student_uuid = $2::uuid
           AND NOT EXISTS (SELECT 1 FROM public.assignment_files f
             WHERE f.assignment_id = t.assignment_id
               AND f.student_uuid = $2::uuid
               AND f.file_id NOT IN (SELECT file_id FROM gone))
       )
       SELECT title, ARRAY(SELECT file_id::text FROM gone) AS removed
       FROM target`,
      [assignmentId, studentId, today(), fileId],
    );
    if (rows.length === 0) return failed(CLOSED);
    // It's no longer listed, so a file that can't be deleted is only reported.
    for (const id of rows[0].removed) {
      await deleteFile(assignmentKey(assignmentId, studentId, id)).catch(
        (error) => logError("Deleting handed-in work", error),
      );
    }
    await logAccess(user, "Took back assignment", {
      studentId,
      detail: rows[0].title,
    });
  } catch (error) {
    logError("Taking back an assignment", error);
    return failed(COULD_NOT_SAVE);
  }
  revalidatePath("/dashboard", "layout");
  return saved("Taken back.");
}
