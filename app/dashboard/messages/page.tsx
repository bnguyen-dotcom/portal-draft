import type { Metadata } from "next";
import Link from "next/link";
import { mutedClass } from "../grades/styles";
import DataTable from "../lists/data-table";
import type { Column } from "../lists/table-state";
import { boxes, folders, isBox, loadBox, MAX_LISTED } from "./data";
import DraftList from "./draft-list";
import { EmptyFolder, FileMark } from "./folder-list";
import MessagesFrame, { checkMessages, failed, LoadError } from "./frame";
import MailWindow from "./mail-window";
import { MoveButton } from "./trash";

export const metadata: Metadata = {
  title: "Messages | Portal",
};

async function Messages({
  searchParams,
}: Pick<PageProps<"/dashboard/messages">, "searchParams">) {
  const { user, notice } = await checkMessages();
  if (!user) return notice;
  const { box: requested } = await searchParams;
  if (requested === "drafts") {
    return (
      <MailWindow current="drafts">
        <h2 className="mb-4 text-xl font-semibold tracking-tight">
          {folders.drafts}
        </h2>
        <DraftList user={user} />
      </MailWindow>
    );
  }
  const box = isBox(requested) ? requested : "inbox";
  const threads = await loadBox(user, box).catch(failed);
  if (!threads) return <LoadError />;

  const columns: Column[] = [
    { key: "move", label: "", plain: true, className: "w-12" },
    { key: "people", label: box === "sent" ? "To" : "From" },
    { key: "subject", label: "Subject", className: "min-w-40" },
    {
      key: "date",
      label: "Date",
      type: "date",
      className: "sm:whitespace-nowrap",
    },
  ];
  return (
    <MailWindow current={box}>
      <h2 className="mb-4 text-xl font-semibold tracking-tight">
        {boxes[box]}
      </h2>
      {threads.length === 0 ? (
        <EmptyFolder
          folder={box}
          headings={[box === "sent" ? "To" : "From", "Subject", "Date"]}
        />
      ) : (
        <DataTable
          key={box}
          inCard
          columns={columns}
          rows={threads.map((thread) => {
            const isNew = thread.unread > 0;
            return {
              id: thread.thread_id,
              // Filtering by subject also looks in the start of the message.
              values: [
                null,
                thread.people,
                `${thread.subject} ${thread.preview}`,
                thread.sent_on,
              ],
              order: [null, thread.people, thread.subject, thread.sent_on],
              cells: [
                <MoveButton
                  key="move"
                  threadId={thread.thread_id}
                  subject={thread.subject}
                  isArchived={box === "archived"}
                />,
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
                    {thread.has_files && <FileMark />}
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
    </MailWindow>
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
