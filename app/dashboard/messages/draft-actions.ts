"use server";

import { revalidatePath } from "next/cache";
import { query } from "../../lib/db";
import { can, getUser } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import { MAX_DRAFTS } from "./drafts";
import { MAX_ATTACHED } from "./file-limits";
import { readLines, toText } from "./rich";
import { removeUnsent } from "./unsent-files";

// Actions can be called directly, so each one checks who is calling.
async function getWriter() {
  const user = await getUser();
  return user && can(user, "messages") ? user : null;
}

const logError = (what: string, error: unknown) =>
  console.error(
    `${what} failed:`,
    (error as { code?: string }).code ?? (error as Error).name,
  );

const readAll = (formData: FormData, name: string, most: number) =>
  [...new Set(formData.getAll(name).map(String))]
    .filter((value) => value.length <= 200)
    .slice(0, most);

/**
 * Keeps what someone has written so far. One with nothing in it is removed.
 * Returns null if it couldn't be saved.
 */
export async function saveDraft(
  draftId: string,
  threadId: string | null,
  formData: FormData,
): Promise<"saved" | "empty" | null> {
  const user = await getWriter();
  if (!user || !isUuid(String(draftId))) return null;
  if (threadId !== null && !isUuid(String(threadId))) return null;
  const given = formData.get("rich");
  const lines = given ? readLines(String(given)) : [];
  if (!lines) return null;
  const subject = String(formData.get("subject") ?? "")
    .replace(/[\s\0]+/g, " ")
    .trim()
    .slice(0, 150);
  const people = readAll(formData, "people", 50);
  const groups = readAll(formData, "groups", 200);
  const files = readAll(formData, "files", MAX_ATTACHED).filter(isUuid);
  try {
    if (
      !subject &&
      !toText(lines) &&
      people.length + groups.length + files.length === 0
    ) {
      await query(
        "DELETE FROM public.message_drafts WHERE draft_id = $1 AND user_id = $2",
        [draftId, user.id],
      );
      return "empty";
    }
    const { rows } = await query<{ count: number }>(
      `WITH saved AS (
         INSERT INTO public.message_drafts (draft_id, user_id, thread_id,
           subject, rich, people, groups, answer, everyone)
         SELECT $1::uuid, $2::text, $3::uuid, $4::text, $5::jsonb, $6::text[],
           $7::text[], $8::text, $9::boolean
         -- Only for conversations they're in.
         WHERE ($3::uuid IS NULL OR EXISTS (
             SELECT 1 FROM public.messages m
             LEFT JOIN public.message_recipients r
               ON r.message_id = m.message_id AND r.user_id = $2::text
             WHERE m.thread_id = $3::uuid
               AND (m.sender_id = $2::text OR r.user_id IS NOT NULL)))
           AND (SELECT count(*) FROM public.message_drafts d
             WHERE d.user_id = $2::text AND d.draft_id <> $1::uuid
           ) < ${MAX_DRAFTS}
         ON CONFLICT (draft_id) DO UPDATE SET subject = excluded.subject,
           rich = excluded.rich, people = excluded.people,
           groups = excluded.groups, answer = excluded.answer,
           everyone = excluded.everyone, updated_at = now()
         WHERE message_drafts.user_id = $2::text
         RETURNING draft_id
       ), kept AS (
         UPDATE public.message_files f
         SET draft_id = CASE WHEN f.file_id = ANY ($10::uuid[])
           THEN saved.draft_id END
         FROM saved
         WHERE f.uploaded_by = $2::text AND f.message_id IS NULL
           AND (f.draft_id = saved.draft_id
             OR (f.draft_id IS NULL AND f.file_id = ANY ($10::uuid[])))
       )
       SELECT count(*)::int AS count FROM saved`,
      [
        draftId,
        user.id,
        threadId,
        subject,
        JSON.stringify(lines),
        people,
        groups,
        String(formData.get("answer") ?? "")
          .replace(/\D/g, "")
          .slice(0, 20),
        formData.get("everyone") === "on",
        files,
      ],
    );
    return rows[0].count === 1 ? "saved" : null;
  } catch (error) {
    logError("Saving a draft", error);
    return null;
  }
}

/** Throws a draft away, along with its files. */
export async function discardDraft(draftId: string) {
  const user = await getWriter();
  if (!user || !isUuid(String(draftId))) return false;
  try {
    await removeUnsent(user, "draft_id = $2::uuid", draftId);
    await query(
      "DELETE FROM public.message_drafts WHERE draft_id = $1 AND user_id = $2",
      [draftId, user.id],
    );
  } catch (error) {
    logError("Discarding a draft", error);
    return false;
  }
  revalidatePath("/dashboard/messages", "layout");
  return true;
}
