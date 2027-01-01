"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess } from "../../lib/access";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { can, getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import type { SaveState } from "../grades/actions";
import { findAnswers, loadThread } from "./data";
import { MAX_ATTACHED } from "./file-limits";
import { inTarget, loadTargets, reachable } from "./people";
import { isFormatted, MAX_BODY, readLines, toText } from "./rich";

const failed = (message: string) => ({ message, isError: true });
const OFF =
  "You can't use messages right now. Copy your text if you want to keep it.";
const FILES_GONE =
  "One of the files isn't there any more. Remove it and attach it again.";
const COULD_NOT_SEND = "Couldn't send. Your text is still here, so try again.";
/** Enough for anyone writing by hand, but not for a script. */
const MAX_PER_HOUR = 60;

// Actions can be called directly, so each one checks who is calling.
async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

/** Reads the text, its formatting and the files attached to it. */
function readBody(formData: FormData) {
  const given = formData.get("rich");
  const lines = given ? readLines(String(given)) : null;
  if (given && !lines) return { problem: "That message can't be sent." };
  const body = lines
    ? toText(lines)
    : String(formData.get("body") ?? "")
        .replace(/\r\n/g, "\n")
        .trim();
  const files = [...new Set(formData.getAll("files").map(String))];
  if (files.length > MAX_ATTACHED) {
    return { problem: `Attach up to ${MAX_ATTACHED} files.` };
  }
  if (!files.every(isUuid)) return { problem: FILES_GONE };
  if (!body) return { problem: "Write a message." };
  if (body.length > MAX_BODY) {
    return {
      problem: `Messages can be up to ${MAX_BODY.toLocaleString("en-US")} characters.`,
    };
  }
  const rich = lines && isFormatted(lines) ? JSON.stringify(lines) : null;
  return { body, rich, files };
}

// Both take the SQL for the sender and for the list of files. Nobody can send a
// file that someone else attached, or one that's already in another message.
const countFiles = (sender: string, files: string) =>
  `(SELECT count(*) FROM public.message_files f
    WHERE f.file_id = ANY (${files}::uuid[]) AND f.uploaded_by = ${sender}
      AND f.message_id IS NULL) = cardinality(${files}::uuid[])`;
const attachFiles = (sender: string, files: string) =>
  `UPDATE public.message_files f SET message_id = message.message_id, draft_id = NULL
   FROM message WHERE f.file_id = ANY (${files}::uuid[])
     AND f.uploaded_by = ${sender} AND f.message_id IS NULL`;

async function hasSentTooMany(user: User) {
  const { rows } = await query<{ sent: number }>(
    `SELECT count(*)::int AS sent FROM public.messages
     WHERE sender_id = $1 AND sent_at > now() - interval '1 hour'`,
    [user.id],
  );
  return rows[0].sent >= MAX_PER_HOUR;
}
const TOO_MANY = "You've sent a lot of messages. Try again in an hour.";

const countPeople = (count: number) =>
  `${count} ${count === 1 ? "person" : "people"}`;

/** Starts a conversation with people, with whole groups, or with both. */
export async function sendMessage(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!can(user, "messages")) return failed(OFF);
  const subject = String(formData.get("subject") ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const people = [...new Set(formData.getAll("people").map(String))];
  const chosen = new Set(formData.getAll("groups").map(String));
  const draft = String(formData.get("draft") ?? "");
  const { body, rich, files, problem } = readBody(formData);
  if (people.length + chosen.size === 0) {
    return failed("Choose who it's for.");
  }
  if (people.length > 50) {
    return failed("Choose up to 50 people, or use a group.");
  }
  if (!subject || subject.length > 150) {
    return failed("Enter a subject, up to 150 characters.");
  }
  if (problem !== undefined) return failed(problem);

  let threadId: string;
  try {
    if (await hasSentTooMany(user)) return failed(TOO_MANY);
    const targets =
      chosen.size > 0
        ? (await loadTargets(user)).filter(({ value }) => chosen.has(value))
        : [];
    if (targets.length !== chosen.size) {
      return failed("You can't write to that group.");
    }
    const toGroups =
      [
        ...targets.map(({ label }) => label),
        ...(people.length > 0 && targets.length > 0
          ? [countPeople(people.length)]
          : []),
      ].join(", ") || null;

    const params: unknown[] = [
      user.id,
      people,
      subject,
      body,
      toGroups,
      rich,
      files,
      isUuid(draft) ? draft : null,
    ];
    const canReach = reachable(user, params);
    const inGroups = targets.map(({ value }) => inTarget(value, params));
    // One statement, so a message always has everyone it was sent to.
    const { rows } = await query<{
      missing: number;
      count: number;
      has_files: boolean;
      thread_id: string | null;
    }>(
      `WITH receivers AS MATERIALIZED (
         SELECT p.user_id FROM public.portal_users p
         WHERE ${canReach} AND (${[
           "p.user_id = ANY ($2::text[])",
           ...inGroups,
         ].join(" OR ")})
       ), checked AS MATERIALIZED (
         SELECT (SELECT count(*)::int FROM receivers) AS count,
           (SELECT count(*)::int FROM unnest($2::text[]) AS w(id)
             WHERE id NOT IN (SELECT user_id FROM receivers)) AS missing,
           ${countFiles("$1::text", "$7")} AS has_files
       ), thread AS (
         INSERT INTO public.message_threads (subject)
         SELECT $3::text FROM checked
         WHERE count > 0 AND missing = 0 AND has_files
         RETURNING thread_id
       ), message AS (
         INSERT INTO public.messages (thread_id, sender_id, body, to_groups, rich)
         SELECT thread_id, $1::text, $4::text, $5::text, $6::jsonb FROM thread
         RETURNING message_id
       ), attached AS (
         ${attachFiles("$1::text", "$7")}
       ), drafted AS (
         DELETE FROM public.message_drafts
         WHERE draft_id = $8::uuid AND user_id = $1::text
           AND EXISTS (SELECT 1 FROM message)
       ), sent AS (
         INSERT INTO public.message_recipients (message_id, user_id)
         SELECT message_id, user_id FROM message, receivers
       )
       SELECT *, (SELECT thread_id FROM thread) FROM checked`,
      params,
    );
    const [{ missing, count, has_files, thread_id }] = rows;
    if (missing > 0) {
      return failed(
        "You can't write to one of those people. Remove them and try again.",
      );
    }
    if (!has_files) return failed(FILES_GONE);
    if (!thread_id) return failed("Nobody in that group has an account yet.");
    threadId = thread_id;
    await logAccess(user, "Sent message", {
      detail: `To ${countPeople(count)}${toGroups ? `: ${toGroups}` : ""}`,
    });
  } catch (error) {
    console.error(
      "Sending a message failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed(COULD_NOT_SEND);
  }
  revalidatePath("/dashboard/messages", "layout");
  redirect(`/dashboard/messages/${threadId}?sent=1`);
}

/** Answers a conversation, or adds to it if nobody has answered yet. */
export async function sendReply(
  threadId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!can(user, "messages")) return failed(OFF);
  if (!isUuid(String(threadId))) return failed("That request isn't valid.");
  const { body, rich, files, problem } = readBody(formData);
  if (problem !== undefined) return failed(problem);
  try {
    if (await hasSentTooMany(user)) return failed(TOO_MANY);
    const thread = await loadThread(user, threadId);
    if (!thread) return failed("That conversation isn't here.");
    // Someone who wrote to a group can get answers from several people.
    const chosen = String(formData.get("answer") ?? "");
    const source = findAnswers(thread.messages).find(
      ({ message_id }) => message_id === chosen,
    );
    if (!source) return failed("Choose who to answer.");
    // Anyone can answer the person who wrote to them. Everyone else has to be
    // someone they could write to anyway.
    const isToAll =
      !source.is_received ||
      (!source.is_group &&
        !isFamily(user.group) &&
        formData.get("everyone") === "on");
    const params: unknown[] = [
      user.id,
      source.message_id,
      source.is_received ? source.sender_id : null,
      isToAll,
      threadId,
      body,
      rich,
      files,
    ];
    const canReach = reachable(user, params);
    const { rows } = await query<{ count: number; has_files: boolean }>(
      `WITH receivers AS MATERIALIZED (
         SELECT p.user_id FROM public.portal_users p
         WHERE p.is_active AND p.user_id <> $1::text AND (
           p.user_id = $3::text OR ($4::boolean AND ${canReach} AND EXISTS (
             SELECT 1 FROM public.message_recipients r
             WHERE r.message_id = $2::bigint AND r.user_id = p.user_id)))
       ), checked AS MATERIALIZED (
         SELECT ${countFiles("$1::text", "$8")} AS has_files
       ), message AS (
         INSERT INTO public.messages (thread_id, sender_id, body, rich, to_groups)
         SELECT $5::uuid, $1::text, $6::text, $7::jsonb,
           -- Adding to a message for a group goes to the same group.
           CASE WHEN $3::text IS NULL THEN (SELECT s.to_groups
             FROM public.messages s WHERE s.message_id = $2::bigint) END
         WHERE EXISTS (SELECT 1 FROM receivers)
           AND (SELECT has_files FROM checked)
         RETURNING message_id
       ), attached AS (
         ${attachFiles("$1::text", "$8")}
       ), drafted AS (
         DELETE FROM public.message_drafts
         WHERE thread_id = $5::uuid AND user_id = $1::text
           AND EXISTS (SELECT 1 FROM message)
       ), sent AS (
         INSERT INTO public.message_recipients (message_id, user_id)
         SELECT message_id, user_id FROM message, receivers
       )
       SELECT (SELECT count(*)::int FROM receivers) AS count, has_files
       FROM checked`,
      params,
    );
    const [{ count, has_files }] = rows;
    if (!has_files) return failed(FILES_GONE);
    if (count === 0) {
      return failed("They can't get messages any more.");
    }
    await logAccess(user, "Sent message", {
      detail: `Reply to ${countPeople(count)}`,
    });
    revalidatePath("/dashboard/messages", "layout");
    return { message: `Sent to ${countPeople(count)}.`, isError: false };
  } catch (error) {
    console.error(
      "Sending a reply failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return failed(COULD_NOT_SEND);
  }
}

/** Runs one change to this person's side of a conversation. */
async function change(threadId: string, sql: string) {
  const user = await requireSignedIn();
  if (!can(user, "messages") || !isUuid(String(threadId))) return false;
  try {
    await query(sql, [user.id, threadId]);
  } catch (error) {
    console.error(
      "Changing a conversation failed:",
      (error as { code?: string }).code ?? "no error code",
    );
    return false;
  }
  revalidatePath("/dashboard/messages", "layout");
  return true;
}

export async function markRead(threadId: string) {
  return change(
    threadId,
    `UPDATE public.message_recipients r SET read_at = now()
     FROM public.messages m
     WHERE m.message_id = r.message_id AND m.thread_id = $2
       AND r.user_id = $1 AND r.read_at IS NULL`,
  );
}

/** Moves a conversation to Archived, or back. Nothing is ever deleted. */
export async function setArchived(threadId: string, isArchived: boolean) {
  const [value, old] =
    isArchived === true ? ["now()", "IS NULL"] : ["NULL", "IS NOT NULL"];
  return change(
    threadId,
    `WITH received AS (
       UPDATE public.message_recipients r SET archived_at = ${value}
       FROM public.messages m
       WHERE m.message_id = r.message_id AND m.thread_id = $2
         AND r.user_id = $1 AND r.archived_at ${old}
     )
     UPDATE public.messages SET sender_archived_at = ${value}
     WHERE thread_id = $2 AND sender_id = $1 AND sender_archived_at ${old}`,
  );
}
