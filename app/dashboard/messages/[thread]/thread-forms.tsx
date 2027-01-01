"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { submitTo } from "../../../submit-form";
import { inputClass } from "../../grades/styles";
import { markRead, sendReply } from "../actions";
import type { Draft } from "../drafts";
import MessageBox from "../message-box";
import { MESSAGES_READ } from "../unread-count";
import { useDraft } from "../use-draft";

export type Answer = {
  /** The message to answer. */
  id: string;
  label: string;
  /** How many other people can be included. */
  others: number;
};

type ReplyProps = {
  threadId: string;
  answers: Answer[];
  /** The draft it starts with, if there is one. */
  saved: Draft | null;
};

/** The form to answer with. Discarding a draft starts an empty one. */
export function ReplyForm(props: ReplyProps) {
  const [discarded, setDiscarded] = useState(0);
  // The draft as it was at first. Later ones only have what's typed here.
  const [saved] = useState(props.saved);
  return (
    <ReplyFields
      key={discarded}
      {...props}
      saved={discarded > 0 ? null : saved}
      onDiscarded={() => setDiscarded(discarded + 1)}
    />
  );
}

function ReplyFields({
  threadId,
  answers,
  saved,
  onDiscarded,
}: ReplyProps & { onDiscarded: () => void }) {
  const [state, action, isPending] = useActionState(
    sendReply.bind(null, threadId),
    null,
  );
  const [chosen, setChosen] = useState(saved?.answer ?? answers[0].id);
  const form = useRef<HTMLFormElement>(null);
  const { status, check, pause, discard } = useDraft({
    form,
    draftId: saved?.draft_id ?? null,
    threadId,
    isSaved: !!saved,
    state,
  });
  const answer = answers.find(({ id }) => id === chosen) ?? answers[0];
  return (
    <form
      ref={form}
      onInput={check}
      onSubmit={(event) => {
        pause();
        submitTo(action)(event);
      }}
      className="flex flex-col gap-3"
    >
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
            defaultChecked={saved?.everyone}
            className="size-4 accent-blue-600"
          />
          Also send it to the other{" "}
          {answer.others === 1 ? "person" : `${answer.others} people`} who got
          this
        </label>
      )}
      <MessageBox
        label={answer.label}
        isPending={isPending}
        state={state}
        first={saved}
        draft={{
          status,
          onDiscard: async () => {
            if (await discard()) onDiscarded();
          },
        }}
      />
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
