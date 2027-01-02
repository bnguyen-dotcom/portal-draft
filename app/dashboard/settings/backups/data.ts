import { Readable, pipeline } from "node:stream";
import { createGzip } from "node:zlib";
import { writeBackup } from "../../../lib/backup";
import { connect, query } from "../../../lib/db";

/** How many copies from before a restore are kept. */
export const COPIES_KEPT = 3;

/** A new backup as a compressed stream, and its connection's release. */
export async function streamBackup() {
  const db = await connect();
  const zipped = createGzip();
  pipeline(Readable.from(writeBackup(db)), zipped, (error) => {
    if (error) console.error("Writing a backup failed:", error.message);
    db.release(Boolean(error));
  });
  return zipped;
}

export type Restore = {
  restore_id: string;
  backup_at: string;
  started_by: string;
  started_at: string;
  is_done: boolean;
  has_copy: boolean;
};

const time = (column: string) =>
  `to_char(${column} AT TIME ZONE 'America/Los_Angeles', 'YYYY-MM-DD HH24:MI')
    AS ${column}`;

export async function loadRestores() {
  const { rows } = await query<Restore>(
    `SELECT restore_id, started_by, has_copy, ${time("backup_at")},
       ${time("started_at")}, finished_at IS NOT NULL AS is_done
     FROM public.restores r ORDER BY r.started_at DESC LIMIT 20`,
  );
  return rows;
}
