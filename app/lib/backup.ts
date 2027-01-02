import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import pg from "pg";
import { type Connection, query } from "./db";

/*
 * A backup is a gzipped text file. Its first line describes it, each line after
 * that holds some rows of one table, and its last line is a checksum, so that a
 * damaged or unfinished file is never used.
 */

const FORMAT = "portal-backup-1";
const ROWS_PER_LINE = 5000;
const MAX_LINE = 128 * 1024 * 1024;
const NEW_LINE = 10;

/** Never in a backup: the history of using them. */
const LEFT_OUT = ["restores"];
/**
 * Restoring only adds what's missing here, so nobody gets back access that was
 * taken away since, and the log still says what happened.
 */
const ADDED_TO = ["portal_users", "access_log"];
/** Restoring leaves these alone unless they're empty, for the same reason. */
const SETTINGS = ["group_permissions", "portal_settings"];
const isKept = (table: string) =>
  [...LEFT_OUT, ...ADDED_TO, ...SETTINGS].includes(table);

type Table = { name: string; columns: string[]; rows: number };
type Header = { format: string; site: string; at: string; tables: Table[] };

/** A problem to explain to the person. Any other error is unexpected. */
export class BackupError extends Error {}

const DAMAGED =
  "This file is damaged or unfinished, so it can't be used. Download the backup again, or try another one.";

/** Which site a backup belongs to. Live and preview have their own accounts. */
const thisSite = () => process.env.COGNITO_USER_POOL_ID ?? "local";

const name = pg.escapeIdentifier;
const inPublic = (table: string) => `public.${name(table)}`;

/** The tables, with each one after the tables it refers to. */
async function loadTables(db: Connection) {
  const { rows } = await db.query<{
    name: string;
    columns: string[];
    needs: string[];
  }>(
    `SELECT c.relname AS name,
       ARRAY(SELECT a.attname::text FROM pg_attribute a
         WHERE a.attrelid = c.oid AND a.attnum > 0 AND NOT a.attisdropped
           AND a.attgenerated = '' ORDER BY a.attnum) AS columns,
       ARRAY(SELECT DISTINCT p.relname::text
         FROM pg_constraint f JOIN pg_class p ON p.oid = f.confrelid
         WHERE f.conrelid = c.oid AND f.contype = 'f'
           AND f.confrelid <> c.oid) AS needs
     FROM pg_class c
     WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
       AND c.relname <> ALL ($1::text[])
     ORDER BY c.relname`,
    [LEFT_OUT],
  );
  const sorted: typeof rows = [];
  let waiting = rows;
  while (waiting.length > 0) {
    const ready = waiting.filter(({ needs }) =>
      needs.every((need) => !waiting.some((table) => table.name === need)),
    );
    if (ready.length === 0) throw new Error("Tables refer to each other");
    sorted.push(...ready);
    waiting = waiting.filter((table) => !ready.includes(table));
  }
  return sorted;
}

async function countRows(db: Connection, tables: string[]) {
  if (tables.length === 0) return new Map<string, number>();
  const { rows } = await db.query<{ name: string; rows: number }>(
    tables
      .map(
        (table) => `SELECT ${pg.escapeLiteral(table)} AS name,
          count(*)::int AS rows FROM ${inPublic(table)}`,
      )
      .join(" UNION ALL "),
  );
  return new Map(rows.map((row) => [row.name, row.rows]));
}

/** Writes a backup, before it's compressed. All of it is from one moment. */
export async function* writeBackup(db: Connection) {
  const hash = createHash("sha256");
  const line = (text: string) => {
    const bytes = Buffer.from(`${text}\n`);
    hash.update(bytes);
    return bytes;
  };
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
  try {
    const tables = await loadTables(db);
    const counts = await countRows(
      db,
      tables.map((table) => table.name),
    );
    const header: Header = {
      format: FORMAT,
      site: thisSite(),
      at: new Date().toISOString(),
      tables: tables.map((table) => ({
        name: table.name,
        columns: table.columns,
        rows: counts.get(table.name) ?? 0,
      })),
    };
    yield line(JSON.stringify(header));
    for (const table of tables) {
      // A cursor, so that a large table is never all in memory.
      await db.query(
        `DECLARE backup_rows CURSOR FOR SELECT r::text AS row
         FROM (SELECT ${table.columns.map(name).join(", ")}
           FROM ${inPublic(table.name)}) r`,
      );
      for (;;) {
        const { rows } = await db.query<{ row: string }>(
          `FETCH ${ROWS_PER_LINE} FROM backup_rows`,
        );
        if (rows.length === 0) break;
        // Postgres's own short form of a row, without the columns' names.
        const list = JSON.stringify(rows.map(({ row }) => row));
        yield line(`${table.name}\t${rows.length}\t${list}`);
      }
      await db.query("CLOSE backup_rows");
    }
    yield Buffer.from(`end\t${hash.digest("hex")}\n`);
  } finally {
    await db.query("ROLLBACK");
  }
}

/** Splits only at line feeds: the usual ways also split inside some text. */
async function* readLines(file: AsyncIterable<Buffer>) {
  let parts: Buffer[] = [];
  let size = 0;
  for await (const bytes of file) {
    let start = 0;
    for (;;) {
      const end = bytes.indexOf(NEW_LINE, start);
      const part = bytes.subarray(start, end === -1 ? undefined : end + 1);
      parts.push(part);
      size += part.length;
      if (size > MAX_LINE) throw new BackupError(DAMAGED);
      if (end === -1) break;
      yield Buffer.concat(parts);
      parts = [];
      size = 0;
      start = end + 1;
    }
  }
  if (size > 0) throw new BackupError(DAMAGED);
}

function parseHeader(line: Buffer): Header {
  try {
    const header = JSON.parse(line.toString()) as Header;
    if (header.format === FORMAT && Array.isArray(header.tables)) return header;
  } catch {
    // Not one of our files.
  }
  throw new BackupError("This file isn't a backup from this portal.");
}

/**
 * Reads a whole backup, giving each group of rows to `onRows`, and returns its
 * checksum. Throws if any of it is missing or changed.
 */
async function readBackup(
  file: Readable,
  onHeader: (header: Header) => Promise<void>,
  onRows?: (table: Table, rows: string) => Promise<void>,
) {
  const hash = createHash("sha256");
  const unzipped = createGunzip();
  file.on("error", (error) => unzipped.destroy(error));
  file.pipe(unzipped);
  let header: Header | undefined;
  let checksum = "";
  const counts = new Map<string, number>();
  try {
    for await (const line of readLines(unzipped)) {
      if (checksum) throw new BackupError(DAMAGED);
      if (!header) {
        header = parseHeader(line);
        hash.update(line);
        await onHeader(header);
        continue;
      }
      const first = line.indexOf("\t");
      const label = line.subarray(0, first).toString();
      if (label === "end") {
        checksum = line
          .subarray(first + 1)
          .toString()
          .trim();
        if (checksum !== hash.digest("hex")) throw new BackupError(DAMAGED);
        continue;
      }
      hash.update(line);
      const second = line.indexOf("\t", first + 1);
      const table = header.tables.find((item) => item.name === label);
      if (!table) throw new BackupError(DAMAGED);
      const count = Number(line.subarray(first + 1, second));
      counts.set(label, (counts.get(label) ?? 0) + count);
      await onRows?.(table, line.subarray(second + 1).toString());
    }
  } catch (error) {
    // Such as a file that isn't compressed, or was cut short.
    const { code } = error as { code?: string };
    if (code === "Z_DATA_ERROR" && !header) {
      throw new BackupError("This file isn't a backup from this portal.");
    }
    if (code?.startsWith("Z_")) throw new BackupError(DAMAGED);
    throw error;
  } finally {
    file.destroy();
    unzipped.destroy();
  }
  if (
    !header ||
    !checksum ||
    header.tables.some(({ name, rows }) => (counts.get(name) ?? 0) !== rows)
  ) {
    throw new BackupError(DAMAGED);
  }
  return checksum;
}

/** Throws if a backup can't go into this database. */
function checkFits(
  header: Header,
  tables: { name: string; columns: string[] }[],
) {
  if (header.site !== thisSite()) {
    throw new BackupError(
      "This backup is from another site, such as the preview site. It can only go back to the site it came from.",
    );
  }
  const fits = header.tables.every((saved) => {
    const table = tables.find((item) => item.name === saved.name);
    return table && saved.columns.every((name) => table.columns.includes(name));
  });
  if (!fits) {
    throw new BackupError(
      "This backup is from a version of the portal that stores its records differently, so it can't go back as it is.",
    );
  }
}

export type BackupSummary = {
  at: string;
  checksum: string;
  /** Rows in the backup and in the portal now, for the tables it replaces. */
  tables: { name: string; saved: number; now: number }[];
};

/** Reads and checks a whole backup without changing anything. */
export async function checkBackup(
  db: Connection,
  file: Readable,
): Promise<BackupSummary> {
  const tables = await loadTables(db);
  let header: Header | undefined;
  const checksum = await readBackup(file, async (found) => {
    checkFits(found, tables);
    header = found;
  });
  const replaced = tables.map(({ name }) => name).filter((n) => !isKept(n));
  const now = await countRows(db, replaced);
  return {
    at: header!.at,
    checksum,
    tables: replaced.map((name) => ({
      name,
      saved: header!.tables.find((table) => table.name === name)?.rows ?? 0,
      now: now.get(name) ?? 0,
    })),
  };
}

/** Held while a backup is going in, so two can't at once. */
const RESTORE_LOCK = 20270105;

/**
 * Replaces the portal's records with a backup's, all in one transaction: if
 * anything goes wrong, nothing changes.
 */
export async function restoreBackup(
  db: Connection,
  file: Readable,
  restoreId: string,
  expected: string,
) {
  await db.query("BEGIN");
  try {
    await db.query("SET LOCAL lock_timeout = '15s'");
    const lock = await db.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_xact_lock($1) AS locked",
      [RESTORE_LOCK],
    );
    if (!lock.rows[0].locked) {
      throw new BackupError("Another backup is being put back right now.");
    }
    const tables = await loadTables(db);
    const filled = await countRows(db, SETTINGS);
    const shapes = new Set<string>();
    const checksum = await readBackup(
      file,
      async (header) => {
        checkFits(header, tables);
        const replaced = tables.filter((table) => !isKept(table.name));
        await db.query(
          `TRUNCATE ${replaced.map((table) => inPublic(table.name)).join(", ")}`,
        );
      },
      async ({ name: table, columns }, rows) => {
        if (SETTINGS.includes(table) && filled.get(table)) return;
        // checkFits made sure that these are this database's own names.
        const list = columns.map(name).join(", ");
        if (!shapes.has(table)) {
          // An empty table with only the backup's columns, to read rows with.
          shapes.add(table);
          await db.query(
            `CREATE TEMP TABLE ${name(`backup_${table}`)} ON COMMIT DROP AS
             SELECT ${list} FROM ${inPublic(table)} WITH NO DATA`,
          );
        }
        await db.query(
          `INSERT INTO ${inPublic(table)} (${list}) OVERRIDING SYSTEM VALUE
           SELECT (r.v).* FROM (
             SELECT t::pg_temp.${name(`backup_${table}`)} AS v
             FROM json_array_elements_text($1::json) t OFFSET 0) r
           ${ADDED_TO.includes(table) ? "ON CONFLICT DO NOTHING" : ""}`,
          [rows],
        );
      },
    );
    if (checksum !== expected) {
      throw new BackupError("The file changed since you checked it.");
    }
    await db.query("SET CONSTRAINTS ALL IMMEDIATE");

    // New records must not reuse a number, here or in the backup.
    const { rows: numbered } = await db.query<{
      name: string;
      column: string;
      sequence: string;
    }>(
      `SELECT c.relname AS name, a.attname AS column,
         pg_get_serial_sequence(format('public.%I', c.relname), a.attname)
           AS sequence
       FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relnamespace = 'public'::regnamespace AND c.relkind = 'r'
         AND a.attidentity <> ''`,
    );
    for (const { name: table, column, sequence } of numbered) {
      await db.query(
        `SELECT setval($1::regclass, m.top)
         FROM (SELECT max(${name(column)}) AS top FROM ${inPublic(table)}) m,
           ${sequence} s
         WHERE m.top > s.last_value`,
        [sequence],
      );
    }
    await db.query(
      "UPDATE public.restores SET finished_at = now() WHERE restore_id = $1",
      [restoreId],
    );
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  }
  // So the database plans its queries for the new records.
  await db.query("ANALYZE").catch(() => undefined);
}

/** Is a backup going in right now? */
export async function isRestoring() {
  const { rows } = await query(
    `SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND objid = $1
       AND database = (SELECT oid FROM pg_database
         WHERE datname = current_database())`,
    [RESTORE_LOCK],
  );
  return rows.length > 0;
}
