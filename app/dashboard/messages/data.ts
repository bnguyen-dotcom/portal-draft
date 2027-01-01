import { query } from "../../lib/db";
import { type Group, groups, isFamily } from "../../lib/permissions";
import type { User } from "../../lib/session";
import type { FileInfo } from "../assignments/rules";
import { nameOf } from "./people";
import type { Line } from "./rich";

/** Whether an admin has messages on for the portal. */
export async function areMessagesOn() {
  const { rows } = await query<{ messages_on: boolean }>(
    "SELECT messages_on FROM public.portal_settings",
  );
  return rows[0]?.messages_on ?? true;
}

export type Box = "inbox" | "sent" | "archived";
export const boxes: Record<Box, string> = {
  inbox: "Inbox",
  sent: "Sent",
  archived: "Archived",
};
export const isBox = (value: unknown): value is Box =>
  typeof value === "string" && Object.hasOwn(boxes, value);

/** The boxes, and drafts, which aren't conversations yet. */
export type Folder = Box | "drafts";
export const folders: Record<Folder, string> = {
  inbox: boxes.inbox,
  drafts: "Drafts",
  sent: boxes.sent,
  archived: boxes.archived,
};
export const folderPage = (folder: Folder) =>
  `/dashboard/messages${folder === "inbox" ? "" : `?box=${folder}`}`;

/** The most conversations a box lists. */
export const MAX_LISTED = 500;

const when = (column: string) =>
  `to_char(${column} AT TIME ZONE 'America/Los_Angeles',
     'Mon FMDD, YYYY FMHH12:MI AM')`;

/** The messages this person sent or received: $1 is their account. */
const own = `SELECT m.*, r.user_id IS NOT NULL AS is_received, r.read_at,
    CASE WHEN r.user_id IS NULL THEN m.sender_archived_at ELSE r.archived_at
    END AS archived_at
  FROM public.messages m LEFT JOIN public.message_recipients r
    ON r.message_id = m.message_id AND r.user_id = $1
  WHERE (m.sender_id = $1 OR r.user_id = $1)`;

/** Who got a message. People who got it through a group aren't named. */
const receivers = (message: string) => `(
  SELECT string_agg(${nameOf("u")}, ', ' ORDER BY ${nameOf("u")})
  FROM public.message_recipients o JOIN public.portal_users u USING (user_id)
  WHERE o.message_id = ${message}.message_id
    AND ${message}.to_groups IS NULL)`;

export type ThreadRow = {
  thread_id: string;
  subject: string;
  /** Who else is in it: who wrote, or who it went to. */
  people: string;
  sent_on: string;
  sent_at: string;
  preview: string;
  messages: number;
  unread: number;
  has_files: boolean;
};

export async function loadBox(user: User, box: Box) {
  const inBox = {
    inbox: "bool_or(is_received AND archived_at IS NULL)",
    sent: "bool_or(NOT is_received AND archived_at IS NULL)",
    archived: `bool_or(archived_at IS NOT NULL)
      AND NOT bool_or(is_received AND archived_at IS NULL)`,
  }[box];
  const { rows } = await query<ThreadRow>(
    `WITH own AS MATERIALIZED (${own}), listed AS (
       SELECT thread_id, max(message_id) AS last_id, count(*)::int AS messages,
         (count(*) FILTER (WHERE is_received AND read_at IS NULL
           AND archived_at IS NULL))::int AS unread,
         max(message_id) FILTER (WHERE sender_id = $1) AS last_sent
       FROM own GROUP BY thread_id HAVING ${inBox}
       ORDER BY max(message_id) DESC LIMIT ${MAX_LISTED}
     )
     SELECT l.thread_id, t.subject, l.messages, l.unread,
       EXISTS (SELECT 1 FROM own o JOIN public.message_files f
         ON f.message_id = o.message_id
         WHERE o.thread_id = l.thread_id) AS has_files,
       left(regexp_replace(m.body, '\\s+', ' ', 'g'), 120) AS preview,
       ${when("m.sent_at")} AS sent_at,
       (m.sent_at AT TIME ZONE 'America/Los_Angeles')::date AS sent_on,
       coalesce(${
         box === "sent"
           ? `(SELECT coalesce(s.to_groups, ${receivers("s")})
                FROM own s WHERE s.message_id = l.last_sent)`
           : `(SELECT string_agg(DISTINCT ${nameOf("u")}, ', ')
                FROM own o JOIN public.portal_users u ON u.user_id = o.sender_id
                WHERE o.thread_id = l.thread_id AND o.sender_id <> $1)`
       }, 'Nobody') AS people
     FROM listed l JOIN public.message_threads t USING (thread_id)
     JOIN own m ON m.message_id = l.last_id
     ORDER BY l.last_id DESC`,
    [user.id],
  );
  return rows;
}

export type ThreadMessage = {
  message_id: string;
  sender_id: string;
  sender: string;
  sender_group: Group | null;
  is_active: boolean;
  /** Who it went to, as this person may know it. */
  to: string;
  /** How many people got it. */
  count: number;
  is_group: boolean;
  is_received: boolean;
  is_unread: boolean;
  is_archived: boolean;
  body: string;
  /** How it's formatted. Null if it's only text. */
  rich: Line[] | null;
  files: FileInfo[];
  sent_at: string;
};

/** A conversation, with only the messages this person sent or received. */
export async function loadThread(user: User, threadId: string) {
  const { rows } = await query<
    Omit<ThreadMessage, "to"> & { subject: string; to: string | null }
  >(
    `SELECT m.message_id::text, t.subject, m.sender_id, ${nameOf("u")} AS sender,
       u.group_name AS sender_group, u.is_active, m.body,
       m.rich, coalesce((SELECT json_agg(json_build_object('file_id', f.file_id,
           'file_name', f.file_name, 'size', f.size_bytes)
           ORDER BY f.uploaded_at, f.file_id)
         FROM public.message_files f WHERE f.message_id = m.message_id), '[]')
         AS files,
       coalesce(m.to_groups, ${receivers("m")}) AS to,
       (SELECT count(*)::int FROM public.message_recipients o
         WHERE o.message_id = m.message_id) AS count,
       m.to_groups IS NOT NULL AS is_group, m.is_received,
       m.is_received AND m.read_at IS NULL AS is_unread,
       m.archived_at IS NOT NULL AS is_archived,
       ${when("m.sent_at")} AS sent_at
     FROM (${own} AND m.thread_id = $2) m
     JOIN public.message_threads t USING (thread_id)
     JOIN public.portal_users u ON u.user_id = m.sender_id
     ORDER BY m.message_id`,
    [user.id, threadId],
  );
  if (rows.length === 0) return null;
  // Families don't get to know which other families a message went to.
  const hidesOthers = isFamily(user.group);
  const messages = rows.map(({ subject: _, to, ...message }): ThreadMessage => {
    const others = message.count - 1;
    const hidden =
      others > 0
        ? `You and ${others} ${others === 1 ? "other" : "others"}`
        : "You";
    return {
      ...message,
      to: hidesOthers && message.is_received ? hidden : (to ?? "Nobody"),
    };
  });
  return { subject: rows[0].subject, messages };
}

export const describeSender = ({ sender, sender_group }: ThreadMessage) =>
  sender_group ? `${sender} (${groups[sender_group].label})` : sender;

/**
 * The messages someone can answer, the best one first: the latest from each
 * person who wrote to them, and their own latest to add to it.
 */
export function findAnswers(messages: ThreadMessage[]) {
  const latest = new Map(
    messages.map((message) => [
      message.is_received ? message.sender_id : "own",
      message,
    ]),
  );
  const own = latest.get("own");
  latest.delete("own");
  const received = [...latest.values()].sort(
    (a, b) => Number(b.message_id) - Number(a.message_id),
  );
  const canAdd = own && (own.is_group || received.length === 0);
  return canAdd ? [...received, own] : received;
}

/** A file, if this person sent it, got it, or has just attached it. */
export async function findMessageFile(user: User, fileId: string) {
  const { rows } = await query<{ uploaded_by: string; file_name: string }>(
    `SELECT f.uploaded_by, f.file_name FROM public.message_files f
     WHERE f.file_id = $2 AND (f.uploaded_by = $1 OR EXISTS (
       SELECT 1 FROM public.message_recipients r
       WHERE r.message_id = f.message_id AND r.user_id = $1))`,
    [user.id, fileId],
  );
  return rows[0] ?? null;
}

/** How many conversations have something new, and the newest such message. */
export async function countUnread(user: User) {
  const { rows } = await query<{ unread: number; latest: number }>(
    `SELECT count(DISTINCT m.thread_id)::int AS unread,
       coalesce(max(m.message_id), 0)::float8 AS latest
     FROM public.message_recipients r JOIN public.messages m USING (message_id)
     WHERE r.user_id = $1 AND r.read_at IS NULL AND r.archived_at IS NULL`,
    [user.id],
  );
  return rows[0];
}
