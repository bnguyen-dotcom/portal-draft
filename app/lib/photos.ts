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

const photoKey = (studentId: string, photoId: string) =>
  `students/${studentId}/photos/${photoId}`;

/** Lets the browser upload one small JPEG straight to S3. */
export function createPhotoUpload(studentId: string, photoId: string) {
  const { client, Bucket } = getStorage();
  return createPresignedPost(client, {
    Bucket,
    Key: photoKey(studentId, photoId),
    Fields: { "Content-Type": PHOTO_TYPE },
    Conditions: [["content-length-range", 1, MAX_PHOTO_BYTES]],
    Expires: 300,
  });
}

/** Throws if the photo wasn't uploaded. */
export async function checkPhotoExists(studentId: string, photoId: string) {
  const { client, Bucket } = getStorage();
  await client.send(
    new HeadObjectCommand({ Bucket, Key: photoKey(studentId, photoId) }),
  );
}

export async function deletePhotoFile(studentId: string, photoId: string) {
  const { client, Bucket } = getStorage();
  await client.send(
    new DeleteObjectCommand({ Bucket, Key: photoKey(studentId, photoId) }),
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

    const { client, Bucket } = getStorage();
    const entries = await Promise.all(
      rows.map(async ({ student_uuid, photo_id }) => {
        const command = new GetObjectCommand({
          Bucket,
          Key: photoKey(student_uuid, photo_id),
          ResponseContentType: PHOTO_TYPE,
        });
        const url = await getSignedUrl(client, command, { expiresIn: 600 });
        return [student_uuid, url] as const;
      }),
    );
    return new Map(entries);
  } catch (error) {
    console.error("Loading photos failed:", (error as Error).message);
    return new Map<string, string>();
  }
}
