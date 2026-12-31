import type { Metadata } from "next";
import Link from "next/link";
import { mutedClass, primaryClass } from "../grades/styles";
import DataTable from "../lists/data-table";
import type { Column } from "../lists/table-state";
import { type Box, boxes, isBox, loadBox, MAX_LISTED } from "./data";
import MessagesFrame, { checkMessages, failed, LoadError } from "./frame";

export const metadata: Metadata = {
  title: "Messages | Portal",
};

const boxNames = Object.keys(boxes) as Box[];
const empty: Record<Box, string> = {
  inbox: "Your inbox is empty.",
  sent: "You haven't sent anything yet.",
  archived: "Nothing is archived.",
};

async function Messages({
  searchParams,
}: Pick<PageProps<"/dashboard/messages">, "searchParams">) {
  const { user, notice } = await checkMessages();
  if (!user) return notice;
  const { box: requested } = await searchParams;
  const box = isBox(requested) ? requested : "inbox";
  const threads = await loadBox(user, box).catch(failed);
  if (!threads) return <LoadError />;

  const columns: Column[] = [
    { key: "people", label: box === "sent" ? "To" : "From" },
    { key: "subject", label: "Subject" },
    {
      key: "date",
      label: "Date",
      type: "date",
      className: "whitespace-nowrap",
    },
  ];
  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Messages" className="flex flex-wrap gap-2">
          {boxNames.map((name) => (
            <Link
              key={name}
              href={`/dashboard/messages${name === "inbox" ? "" : `?box=${name}`}`}
              aria-current={name === box ? "page" : undefined}
              className={`rounded-lg border px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                name === box
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
              }`}
            >
              {boxes[name]}
            </Link>
          ))}
        </nav>
        <Link
          href="/dashboard/messages/new"
          className={`flex items-center ${primaryClass}`}
        >
          New message
        </Link>
      </div>
      {threads.length === 0 ? (
        <p>{empty[box]}</p>
      ) : (
        <DataTable
          key={box}
          columns={columns}
          rows={threads.map((thread) => {
            const isNew = thread.unread > 0;
            return {
              id: thread.thread_id,
              // Filtering by subject also looks in the start of the message.
              values: [
                thread.people,
                `${thread.subject} ${thread.preview}`,
                thread.sent_on,
              ],
              order: [thread.people, thread.subject, thread.sent_on],
              cells: [
                <span key="people" className={isNew ? "font-semibold" : ""}>
                  {thread.people}
                  {thread.messages > 1 && (
                    <span className={mutedClass}> ({thread.messages})</span>
                  )}
                </span>,
                <Link
                  key="subject"
                  href={`/dashboard/messages/${thread.thread_id}`}
                  className="block max-w-md hover:underline"
                >
                  <span
                    className={`block break-words ${isNew ? "font-semibold" : ""}`}
                  >
                    {isNew && (
                      <span className="mr-2 rounded-full bg-blue-600 px-2 py-0.5 text-xs text-white">
                        New
                      </span>
                    )}
                    {thread.subject}
                  </span>
                  <span className={`block truncate ${mutedClass}`}>
                    {thread.preview}
                  </span>
                </Link>,
                thread.sent_at,
              ],
            };
          })}
        />
      )}
      {threads.length === MAX_LISTED && (
        <p className={`mt-3 ${mutedClass}`}>
          Only the latest {MAX_LISTED} are listed.
        </p>
      )}
    </>
  );
}

export default function MessagesPage({
  searchParams,
}: PageProps<"/dashboard/messages">) {
  return (
    <MessagesFrame title="Messages">
      <Messages searchParams={searchParams} />
    </MessagesFrame>
  );
}
