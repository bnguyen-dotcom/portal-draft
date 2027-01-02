import type { Readable } from "node:stream";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

export const MAX_FILE_MB = 50;
const LINK_SECONDS = 60;

let client: S3Client | undefined;

// Amplify sets both variables when the S3 bucket is connected to the app.
export function getStorage() {
  const Bucket = process.env.BUCKET_NAME;
  if (!Bucket) throw new Error("BUCKET_NAME is not set");
  client ??= new S3Client({ region: process.env.BUCKET_REGION });
  return { client, Bucket };
}

/** Where a document on a student's record is kept. */
export const documentKey = (studentId: string, documentId: string) =>
  `students/${studentId}/${documentId}`;

/** Where an assignment's file is kept: a student's work, or the teacher's. */
export const assignmentKey = (
  assignmentId: string,
  studentId: string | null,
  fileId: string,
) => `assignments/${assignmentId}/${studentId ?? "teacher"}/${fileId}`;

/** Where a file attached to a message is kept. */
export const messageFileKey = (userId: string, fileId: string) =>
  `messages/${userId}/${fileId}`;

/** Where a doctor's note for an absence is kept. */
export const absenceFileKey = (userId: string, fileId: string) =>
  `absences/${userId}/${fileId}`;

/** Lets the browser upload one file straight to S3, within the size limit. */
export function createUpload(
  Key: string,
  contentType: string,
  maxMegabytes = MAX_FILE_MB,
) {
  const { client, Bucket } = getStorage();
  return createPresignedPost(client, {
    Bucket,
    Key,
    Fields: { "Content-Type": contentType },
    Conditions: [["content-length-range", 1, maxMegabytes * 1024 * 1024]],
    Expires: LINK_SECONDS * 5,
  });
}

/** Returns the uploaded file's real size and type. Throws if it isn't there. */
export async function getUploadedFile(Key: string) {
  const { client, Bucket } = getStorage();
  const file = await client.send(new HeadObjectCommand({ Bucket, Key }));
  return {
    size: file.ContentLength ?? 0,
    contentType: file.ContentType ?? "application/octet-stream",
  };
}

/** Creates a short-lived download link. */
export function createDownloadUrl(Key: string, fileName: string) {
  const { client, Bucket } = getStorage();
  const encodedName = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket,
      Key,
      // Always download, so an uploaded web page can't run in the browser.
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodedName}`,
    }),
    { expiresIn: LINK_SECONDS },
  );
}

/** Opens a file to read it a piece at a time. */
export async function readFile(Key: string) {
  const { client, Bucket } = getStorage();
  const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }));
  return Body as Readable;
}

export async function saveFile(Key: string, Body: Buffer) {
  const { client, Bucket } = getStorage();
  await client.send(new PutObjectCommand({ Bucket, Key, Body }));
}

export async function deleteFile(Key: string) {
  const { client, Bucket } = getStorage();
  await client.send(new DeleteObjectCommand({ Bucket, Key }));
}
