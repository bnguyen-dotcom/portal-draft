import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isFamily } from "../../../lib/permissions";
import { isUuid } from "../../../lib/uuid";
import { BackLink } from "../../grades/parts";
import { boxClass, mutedClass } from "../../grades/styles";
import { describeSender, findAnswers, loadThread } from "../data";
import MessagesFrame, { checkMessages, failed, LoadError } from "../frame";
import { ArchiveButton, MarkRead, ReplyForm } from "./thread-forms";

export const metadata: Metadata = {
  title: "Message | Portal",
};

type Props = PageProps<"/dashboard/messages/[thread]">;

async function Thread({ params, searchParams }: Props) {
  const { user, notice } = await checkMessages();
  if (!user) return notice;
  const [{ thread: id }, { sent }] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const thread = await loadThread(user, id).catch(failed);
  if (thread === undefined) return <LoadError />;
  if (!thread) notFound();

  const { subject, messages } = thread;
  const received = messages.filter((message) => message.is_received);
  const latest = received.at(-1);
  const answers = findAnswers(messages).filter(
    (message) => !message.is_received || message.is_active,
  );
  const isArchived =
    received.length > 0 && received.every((message) => message.is_archived);
  return (
    <>
      <BackLink href="/dashboard/messages" label="Messages" />
      {messages.some((message) => message.is_unread) && (
        <MarkRead key={latest?.message_id} threadId={id} />
      )}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
        <h1 className="min-w-0 text-3xl font-semibold tracking-tight break-words">
          {subject}
        </h1>
        {received.length > 0 && (
          <ArchiveButton threadId={id} isArchived={isArchived} />
        )}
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
            <p className="mt-3 break-words whitespace-pre-wrap">
              {message.body}
            </p>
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
    </>
  );
}

export default function ThreadPage(props: Props) {
  return (
    <MessagesFrame>
      <Thread {...props} />
    </MessagesFrame>
  );
}
