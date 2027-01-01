import { query } from "../../lib/db";
import { deleteFile, messageFileKey } from "../../lib/documents";
import type { User } from "../../lib/session";

/** Takes away files that were never sent. Sent ones can't be removed. */
export async function removeUnsent(user: User, which: string, value: string) {
  const { rows } = await query<{ file_id: string }>(
    `DELETE FROM public.message_files
     WHERE uploaded_by = $1 AND message_id IS NULL AND ${which}
     RETURNING file_id`,
    [user.id, value],
  );
  await Promise.all(
    rows.map(({ file_id }) => deleteFile(messageFileKey(user.id, file_id))),
  );
}
