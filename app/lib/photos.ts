import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { query } from "./db";
import { getStorage } from "./documents";

const PHOTO_TYPE = "image/jpeg";
const MAX_PHOTO_BYTES = 1024 * 1024;

/** Whose photo it is: a student's, on their record, or a user's own. */
export const studentFolder = (studentId: string) => `students/${studentId}`;
export const userFolder = (userId: string) => `users/${userId}`;

const photoKey = (folder: string, photoId: string) =>
  `${folder}/photos/${photoId}`;

function createPhotoLink(folder: string, photoId: string) {
  const { client, Bucket } = getStorage();
  const command = new GetObjectCommand({
    Bucket,
    Key: photoKey(folder, photoId),
    ResponseContentType: PHOTO_TYPE,
  });
  return getSignedUrl(client, command, { expiresIn: 600 });
}

/** Lets the browser upload one small JPEG straight to S3. */
export function createPhotoUpload(folder: string, photoId: string) {
  const { client, Bucket } = getStorage();
  return createPresignedPost(client, {
    Bucket,
    Key: photoKey(folder, photoId),
    Fields: { "Content-Type": PHOTO_TYPE },
    Conditions: [["content-length-range", 1, MAX_PHOTO_BYTES]],
    Expires: 300,
  });
}

/** Throws if the photo wasn't uploaded. */
export async function checkPhotoExists(folder: string, photoId: string) {
  const { client, Bucket } = getStorage();
  await client.send(
    new HeadObjectCommand({ Bucket, Key: photoKey(folder, photoId) }),
  );
}

export async function deletePhotoFile(folder: string, photoId: string) {
  const { client, Bucket } = getStorage();
  await client.send(
    new DeleteObjectCommand({ Bucket, Key: photoKey(folder, photoId) }),
  );
}

/**
 * Returns short-lived image links, keyed by student id. Students without a
 * photo are left out. If photos can't be loaded, pages still work without them.
 */
export async function getPhotoUrls(studentIds: string[]) {
  try {
    const { rows } = await query<{ student_uuid: string; photo_id: string }>(
      `SELECT student_uuid, photo_id FROM public.student_photos
       WHERE student_uuid = ANY ($1::uuid[])`,
      [studentIds],
    );
    if (rows.length === 0) return new Map<string, string>();

    const entries = await Promise.all(
      rows.map(
        async ({ student_uuid, photo_id }) =>
          [
            student_uuid,
            await createPhotoLink(studentFolder(student_uuid), photo_id),
          ] as const,
      ),
    );
    return new Map(entries);
  } catch (error) {
    console.error("Loading photos failed:", (error as Error).message);
    return new Map<string, string>();
  }
}

/** A short-lived link to someone's own picture, if it can be made. */
export async function getOwnPhotoUrl(userId: string, photoId: string) {
  try {
    return await createPhotoLink(userFolder(userId), photoId);
  } catch (error) {
    console.error("Loading an own photo failed:", (error as Error).message);
    return undefined;
  }
}
