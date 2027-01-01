"use client";

import { useActionState, useEffect, useState } from "react";
import { submitTo } from "../../../submit-form";
import { inputClass } from "../../grades/styles";
import { markRead, sendReply } from "../actions";
import MessageBox from "../message-box";
import { MESSAGES_READ } from "../unread-count";

export type Answer = {
  /** The message to answer. */
  id: string;
  label: string;
  /** How many other people can be included. */
  others: number;
};

export function ReplyForm({
  threadId,
  answers,
}: {
  threadId: string;
  answers: Answer[];
}) {
  const [state, action, isPending] = useActionState(
    sendReply.bind(null, threadId),
    null,
  );
  const [chosen, setChosen] = useState(answers[0].id);
  const answer = answers.find(({ id }) => id === chosen) ?? answers[0];
  return (
    <form onSubmit={submitTo(action)} className="flex flex-col gap-3">
      {answers.length > 1 ? (
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Who to answer
          <select
            name="answer"
            value={answer.id}
            onChange={(event) => setChosen(event.target.value)}
            className={`w-full sm:w-fit ${inputClass}`}
          >
            {answers.map(({ id, label }) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="answer" value={answer.id} />
      )}
      {answers.length === 1 && <p className="font-medium">{answer.label}</p>}
      {answer.others > 0 && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            name="everyone"
            className="size-4 accent-blue-600"
          />
          Also send it to the other{" "}
          {answer.others === 1 ? "person" : `${answer.others} people`} who got
          this
        </label>
      )}
      <MessageBox label={answer.label} isPending={isPending} state={state} />
    </form>
  );
}

/** Marks a conversation as read once it's really on the screen. */
export function MarkRead({ threadId }: { threadId: string }) {
  useEffect(() => {
    markRead(threadId).then(
      () => window.dispatchEvent(new Event(MESSAGES_READ)),
      // It stays unread, and opening it again tries again.
      () => {},
    );
  }, [threadId]);
  return null;
}
