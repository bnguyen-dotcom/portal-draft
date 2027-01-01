"use client";

import { useRouter } from "next/navigation";
import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useState,
  useTransition,
} from "react";
import { secondaryClass } from "../grades/styles";
import { setArchived } from "./actions";
import Icon from "./icons";
import { checkUnread } from "./unread-store";

type Notice = { text: string; threadId?: string; wasArchived?: boolean };
export const NoticeContext = createContext<(notice: Notice | null) => void>(
  () => {},
);

export const iconButtonClass =
  "flex size-9 cursor-pointer items-center justify-center rounded-lg text-zinc-600 hover:bg-zinc-200 hover:text-black focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-white";

const SHOWN_FOR = 12_000;

/**
 * Says what was moved, with a way to undo it. It's around every messages page,
 * so it stays when the conversation that was moved goes away.
 */
export function MoveNotice({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), SHOWN_FOR);
    return () => clearTimeout(timer);
  }, [notice]);

  const { text, threadId, wasArchived = false } = notice ?? {};
  return (
    <NoticeContext value={setNotice}>
      {children}
      <div
        role="status"
        className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex justify-center px-4 font-sans"
      >
        {notice && (
          <div className="pointer-events-auto flex items-center gap-4 rounded-lg bg-zinc-900 px-4 py-3 text-sm text-white shadow-lg dark:bg-zinc-100 dark:text-black">
            {text}
            {threadId && (
              <button
                type="button"
                disabled={isPending}
                onClick={() =>
                  startTransition(async () => {
                    const isDone = await setArchived(
                      threadId,
                      wasArchived,
                    ).catch(() => false);
                    checkUnread();
                    setNotice(
                      isDone ? null : { text: "Couldn't undo it. Try again." },
                    );
                  })
                }
                className="cursor-pointer font-semibold underline focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </NoticeContext>
  );
}

/** A trash icon that moves a conversation to Archived, or brings it back. */
export function MoveButton({
  threadId,
  subject,
  isArchived,
  next,
}: {
  threadId: string;
  subject: string;
  isArchived: boolean;
  /** The page to go to afterwards. With this, it also has words. */
  next?: string;
}) {
  const router = useRouter();
  const showNotice = useContext(NoticeContext);
  const [isPending, startTransition] = useTransition();
  const label = isArchived ? "Move back" : "Move to Archived";
  return (
    <button
      type="button"
      disabled={isPending}
      title={label}
      aria-label={next ? undefined : `${label}: ${subject}`}
      onClick={() =>
        startTransition(async () => {
          const isDone = await setArchived(threadId, !isArchived).catch(
            () => false,
          );
          // Archived messages don't count as new.
          checkUnread();
          showNotice(
            isDone
              ? {
                  text: isArchived ? "Moved back." : "Moved to Archived.",
                  threadId,
                  wasArchived: isArchived,
                }
              : { text: "Couldn't move it. Please try again." },
          );
          if (isDone && next) router.push(next);
        })
      }
      className={
        next ? `flex items-center gap-2 ${secondaryClass}` : iconButtonClass
      }
    >
      <Icon name={isArchived ? "restore" : "trash"} />
      {next && label}
    </button>
  );
}
