/** Sends a file from the browser to S3 using a form made by the server. */
export async function postToStorage(
  upload: { url: string; fields: Record<string, string> },
  file: Blob,
) {
  const body = new FormData();
  for (const [name, value] of Object.entries(upload.fields)) {
    body.append(name, value);
  }
  body.append("file", file); // S3 ignores any field after the file.
  const response = await fetch(upload.url, { method: "POST", body });
  return response.ok;
}
