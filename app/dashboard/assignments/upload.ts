import { postToStorage } from "../students/[id]/post-to-storage";
import { startFile } from "./actions";

/** Returns what's wrong with the files someone chose, or null. */
export function checkFiles(files: File[], room: number, maxMegabytes: number) {
  if (files.length > room) {
    return room > 0
      ? `Choose up to ${room} ${room === 1 ? "file" : "files"}.`
      : "There's no room for more files.";
  }
  const empty = files.find((file) => file.size === 0);
  if (empty) return `${empty.name} is empty.`;
  const large = files.find((file) => file.size > maxMegabytes * 1024 * 1024);
  return large ? `${large.name} is larger than ${maxMegabytes} MB.` : null;
}

/** Sends one file to storage. Returns its new id, or null if it failed. */
export async function sendFile(
  assignmentId: string,
  studentId: string | null,
  file: File,
) {
  try {
    const upload = await startFile(assignmentId, studentId, file.type);
    if (!upload || !(await postToStorage(upload, file))) return null;
    return upload.fileId;
  } catch {
    return null;
  }
}
