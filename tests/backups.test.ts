import { Readable } from "node:stream";
import { buffer } from "node:stream/consumers";
import { gunzipSync, gzipSync } from "node:zlib";
import { beforeAll, describe, expect, test, vi } from "vitest";
import {
  putBackupBack,
  readUploadedBackup,
  saveCopyBefore,
} from "../app/dashboard/settings/backups/actions";
import { GET as download } from "../app/dashboard/settings/backups/download/route";
import { as, everyone, outcome, sql } from "./helpers";

/** Storage, instead of S3. */
const files = vi.hoisted(() => new Map<string, Buffer>());
vi.mock("../app/lib/documents", () => ({
  saveFile: async (key: string, file: Buffer) => void files.set(key, file),
  deleteFile: async (key: string) => void files.delete(key),
  readFile: async (key: string) => {
    const file = files.get(key);
    if (!file) throw new Error("No such file");
    return Readable.from([file]);
  },
}));

const UPLOAD = "backups/uploads/mainAdmin";
let backup: Buffer;

/** Every record, except the log and the history of restoring. */
async function readAll() {
  const tables = await sql<{ name: string }>(
    `SELECT relname AS name FROM pg_class
     WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'
       AND relname NOT IN ('access_log', 'restores') ORDER BY relname`,
  );
  const all: Record<string, string[]> = {};
  for (const { name } of tables) {
    const rows = await sql<{ row: string }>(
      `SELECT r::text AS row FROM public."${name}" r`,
    );
    all[name] = rows.map(({ row }) => row).sort();
  }
  return all;
}

const check = () => as("mainAdmin", () => readUploadedBackup("upload"));

/** Goes through every step of putting back the uploaded file. */
async function restore(word = "RESTORE") {
  const summary = await check();
  if (typeof summary === "string" || "error" in summary) {
    throw new Error("The backup wasn't accepted");
  }
  const copy = await as("mainAdmin", () => saveCopyBefore(summary.at));
  if (typeof copy === "string" || "error" in copy) {
    throw new Error("The copy wasn't saved");
  }
  return as("mainAdmin", () =>
    putBackupBack("upload", copy.restoreId, summary.checksum, word),
  );
}

beforeAll(async () => {
  const response = (await as("mainAdmin", download)) as Response;
  backup = await buffer(Readable.fromWeb(response.body as never));
});

describe("who can use backups", () => {
  test.each(everyone.filter((person) => person !== "mainAdmin"))(
    "%s can't",
    async (person) => {
      const response = (await as(person, download)) as Response;
      expect([401, 404]).toContain(response.status);
      expect(
        await as(person, () => putBackupBack("upload", "", "", "RESTORE")),
      ).toMatch(/Not allowed|Went to/);
    },
  );
});

describe("putting a backup back", () => {
  test("brings back every record, and keeps accounts as they are", async () => {
    const before = await readAll();
    await sql("UPDATE students SET first_name = 'Changed'");
    await sql("DELETE FROM guardians");
    await sql(
      "UPDATE portal_users SET is_active = false WHERE username = 'hal'",
    );
    const { portal_users: accounts } = await readAll();

    files.set(UPLOAD, backup);
    expect(await restore()).toEqual({ isDone: true });
    expect(await readAll()).toEqual({ ...before, portal_users: accounts });
  });

  test("needs the word typed", async () => {
    files.set(UPLOAD, backup);
    expect(await restore("restore")).toEqual({
      error: "Type RESTORE to go ahead.",
    });
  });

  test("refuses a damaged file, and changes nothing", async () => {
    const before = await readAll();
    const text = gunzipSync(backup).toString();
    const damaged = [
      backup.subarray(0, backup.length / 2),
      gzipSync(text.replace("Ana", "Eve")),
      gzipSync(text.slice(0, text.lastIndexOf("end\t"))),
      Buffer.from("Not a backup"),
    ];
    for (const file of damaged) {
      files.set(UPLOAD, file);
      expect(outcome((await check()) as { error: string })).toMatch(
        /damaged or unfinished|isn't a backup/,
      );
    }
    expect(await readAll()).toEqual(before);
  });
});
