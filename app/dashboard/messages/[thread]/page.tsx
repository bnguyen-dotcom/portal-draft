import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isFamily } from "../../../lib/permissions";
import { isUuid } from "../../../lib/uuid";
import FileLinks from "../../assignments/file-links";
import { BackLink } from "../../grades/parts";
import { boxClass, mutedClass } from "../../grades/styles";
import {
  boxes,
  describeSender,
  findAnswers,
  folderPage,
  loadThread,
} from "../data";
import { loadDraft } from "../drafts";
import MessagesFrame, { checkMessages, failed, LoadError } from "../frame";
import MailWindow from "../mail-window";
import RichView from "../rich-view";
import { MoveButton } from "../trash";
import { MarkRead, ReplyForm } from "./thread-forms";

export const metadata: Metadata = {
  title: "Message | Portal",
};

type Props = PageProps<"/dashboard/messages/[thread]">;

async function Thread({ params, searchParams }: Props) {
  const { user, notice } = await checkMessages();
  if (!user) return notice;
  const [{ thread: id }, { sent }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const loaded = await Promise.all([
    loadThread(user, id),
    loadDraft(user, { threadId: id }),
  ]).catch(failed);
  if (!loaded) return <LoadError />;
  const [thread, draft] = loaded;
  if (!thread) notFound();

  const { subject, messages } = thread;
  const received = messages.filter((message) => message.is_received);
  const latest = received.at(-1);
  const answers = findAnswers(messages).filter(
    (message) => !message.is_received || message.is_active,
  );
  const isArchived = messages.every((message) => message.is_archived);
  const box = isArchived ? "archived" : received.length > 0 ? "inbox" : "sent";
  const boxPage = folderPage(box);
  return (
    <MailWindow current={box}>
      <BackLink href={boxPage} label={boxes[box]} />
      {messages.some((message) => message.is_unread) && (
        <MarkRead key={latest?.message_id} threadId={id} />
      )}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 text-2xl font-semibold tracking-tight break-words">
          {subject}
        </h1>
        <MoveButton
          threadId={id}
          subject={subject}
          isArchived={isArchived}
          next={boxPage}
        />
      </div>
      {sent === "1" && messages.length === 1 && (
        <p role="status" className="mb-4 text-green-700 dark:text-green-400">
          Sent to {messages[0].count}{" "}
          {messages[0].count === 1 ? "person" : "people"}.
        </p>
      )}
      <ol className="flex flex-col gap-4">
        {messages.map((message) => (
          <li key={message.message_id} className={`p-5 ${boxClass}`}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-4">
              <p className="font-semibold">
                {message.is_received ? describeSender(message) : "You"}
              </p>
              <p className={mutedClass}>{message.sent_at}</p>
            </div>
            <p className={`break-words ${mutedClass}`}>To: {message.to}</p>
            <div className="mt-3">
              {message.rich ? (
                <RichView lines={message.rich} />
              ) : (
                <p className="break-words whitespace-pre-wrap">
                  {message.body}
                </p>
              )}
            </div>
            {message.files.length > 0 && (
              <div className="mt-4 border-t border-zinc-200 pt-3 dark:border-zinc-800">
                <p className="mb-1 text-sm font-medium">
                  {message.files.length}{" "}
                  {message.files.length === 1 ? "file" : "files"}
                </p>
                <FileLinks
                  files={message.files}
                  folder="/dashboard/messages/files"
                />
              </div>
            )}
          </li>
        ))}
      </ol>
      <section className={`mt-6 p-5 ${boxClass}`}>
        {answers.length === 0 ? (
          <p>{latest?.sender} can&apos;t get messages any more.</p>
        ) : (
          <ReplyForm
            // Starts with the latest person again after each message.
            key={messages.at(-1)?.message_id}
            threadId={id}
            saved={draft}
            answers={answers.map((message) => ({
              id: message.message_id,
              label: message.is_received
                ? `Reply to ${message.sender}`
                : `Add to your message for ${message.to}`,
              others:
                message.is_received &&
                !message.is_group &&
                !isFamily(user.group)
                  ? message.count - 1
                  : 0,
            }))}
          />
        )}
      </section>
    </MailWindow>
  );
}

export default function ThreadPage(props: Props) {
  return (
    <MessagesFrame>
      <Thread {...props} />
    </MessagesFrame>
  );
}
