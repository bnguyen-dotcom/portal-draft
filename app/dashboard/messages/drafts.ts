import { query } from "../../lib/db";
import type { User } from "../../lib/session";
import type { FileInfo } from "../assignments/rules";
import { type Contact, findContacts, loadTargets } from "./people";
import { type Line, toText } from "./rich";

/** The most drafts one person can keep. */
export const MAX_DRAFTS = 100;

export type Draft = {
  draft_id: string;
  thread_id: string | null;
  subject: string;
  rich: Line[];
  people: string[];
  groups: string[];
  answer: string;
  everyone: boolean;
  files: FileInfo[];
};

const files = `coalesce((SELECT json_agg(json_build_object(
    'file_id', f.file_id, 'file_name', f.file_name, 'size', f.size_bytes)
    ORDER BY f.uploaded_at, f.file_id)
  FROM public.message_files f
  WHERE f.draft_id = d.draft_id AND f.message_id IS NULL), '[]')`;

/** Someone's own draft: one by its id, or their latest for a conversation. */
export async function loadDraft(
  user: User,
  which: { draftId: string } | { threadId: string },
) {
  const isReply = "threadId" in which;
  const { rows } = await query<Draft>(
    `SELECT d.draft_id, d.thread_id, d.subject, d.rich, d.people, d.groups,
       d.answer, d.everyone, ${files} AS files
     FROM public.message_drafts d
     WHERE d.user_id = $1 AND ${
       isReply ? "d.thread_id = $2" : "d.draft_id = $2 AND d.thread_id IS NULL"
     }
     ORDER BY d.updated_at DESC LIMIT 1`,
    [user.id, isReply ? which.threadId : which.draftId],
  );
  return rows[0] ?? null;
}

export type DraftRow = {
  id: string;
  href: string;
  /** Who it's for so far. */
  people: string;
  subject: string;
  preview: string;
  has_files: boolean;
  saved_on: string;
  saved_at: string;
};

export async function loadDrafts(user: User): Promise<DraftRow[]> {
  const { rows } = await query<
    Omit<Draft, "answer" | "everyone"> & {
      thread_subject: string | null;
      saved_on: string;
      saved_at: string;
    }
  >(
    `SELECT d.draft_id, d.thread_id, d.subject, d.rich, d.people, d.groups,
       ${files} AS files, t.subject AS thread_subject,
       (d.updated_at AT TIME ZONE 'America/Los_Angeles')::date AS saved_on,
       to_char(d.updated_at AT TIME ZONE 'America/Los_Angeles',
         'Mon FMDD, YYYY FMHH12:MI AM') AS saved_at
     FROM public.message_drafts d
     LEFT JOIN public.message_threads t USING (thread_id)
     WHERE d.user_id = $1 ORDER BY d.updated_at DESC`,
    [user.id],
  );
  const ids = [...new Set(rows.flatMap(({ people }) => people))];
  // Only names of people they can write to, like everywhere else.
  const [contacts, targets]: [Contact[], { value: string; label: string }[]] =
    await Promise.all([
      ids.length > 0 ? findContacts(user, "", ids) : [],
      rows.some(({ groups }) => groups.length > 0) ? loadTargets(user) : [],
    ]);
  const names = new Map([
    ...contacts.map(({ id, name }) => [id, name] as const),
    ...targets.map(({ value, label }) => [value, label] as const),
  ]);
  return rows.map((draft) => ({
    id: draft.draft_id,
    href: draft.thread_id
      ? `/dashboard/messages/${draft.thread_id}`
      : `/dashboard/messages/new?draft=${draft.draft_id}`,
    people: draft.thread_id
      ? "Reply"
      : [...draft.groups, ...draft.people]
          .flatMap((id) => names.get(id) ?? [])
          .join(", ") || "Nobody yet",
    subject: draft.thread_subject ?? (draft.subject || "No subject"),
    preview: toText(draft.rich).replace(/\s+/g, " ").slice(0, 120),
    has_files: draft.files.length > 0,
    saved_on: draft.saved_on,
    saved_at: draft.saved_at,
  }));
}
