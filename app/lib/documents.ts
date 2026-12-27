import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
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

const objectKey = (studentId: string, documentId: string) =>
  `students/${studentId}/${documentId}`;

/** Lets the browser upload one file straight to S3, within the size limit. */
export function createUpload(
  studentId: string,
  documentId: string,
  contentType: string,
) {
  const { client, Bucket } = getStorage();
  return createPresignedPost(client, {
    Bucket,
    Key: objectKey(studentId, documentId),
    Fields: { "Content-Type": contentType },
    Conditions: [["content-length-range", 1, MAX_FILE_MB * 1024 * 1024]],
    Expires: LINK_SECONDS * 5,
  });
}

/** Returns the uploaded file's real size and type. Throws if it isn't there. */
export async function getUploadedFile(studentId: string, documentId: string) {
  const { client, Bucket } = getStorage();
  const file = await client.send(
    new HeadObjectCommand({ Bucket, Key: objectKey(studentId, documentId) }),
  );
  return {
    size: file.ContentLength ?? 0,
    contentType: file.ContentType ?? "application/octet-stream",
  };
}

/** Creates a short-lived download link. */
export function createDownloadUrl(
  studentId: string,
  documentId: string,
  fileName: string,
) {
  const { client, Bucket } = getStorage();
  const encodedName = encodeURIComponent(fileName).replace(
    /['()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket,
      Key: objectKey(studentId, documentId),
      // Always download, so an uploaded web page can't run in the browser.
      ResponseContentDisposition: `attachment; filename*=UTF-8''${encodedName}`,
    }),
    { expiresIn: LINK_SECONDS },
  );
}

export async function deleteFile(studentId: string, documentId: string) {
  const { client, Bucket } = getStorage();
  await client.send(
    new DeleteObjectCommand({ Bucket, Key: objectKey(studentId, documentId) }),
  );
}
