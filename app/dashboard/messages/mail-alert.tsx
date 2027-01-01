"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { boxClass, mutedClass } from "../grades/styles";
import Icon from "./icons";
import UnreadCount, { shorten } from "./unread-count";
import { checkUnread, useUnread } from "./unread-store";

const INBOX = "/dashboard/messages";
const SHOWN_FOR = 10_000;
const READ_AFTER = 3000;

// Remembers the newest message that was announced, so it pops up only once.
function readSeen(key: string) {
  try {
    return Number(sessionStorage.getItem(key)) || 0;
  } catch {
    return 0;
  }
}

function writeSeen(key: string, latest: number) {
  try {
    sessionStorage.setItem(key, String(latest));
  } catch {}
}

/** A mail button with the number of new messages, and a note for each new one. */
export default function MailAlert({
  userId,
  className,
}: {
  userId: string;
  className: string;
}) {
  const key = `portal-mail-${userId}`;
  const pathname = usePathname();
  const router = useRouter();
  const { unread, latest } = useUnread();
  const [seen, setSeen] = useState(() => readSeen(key));
  const before = useRef(0);
  const isNew = unread > 0 && latest > seen;

  useEffect(() => {
    checkUnread();
  }, [pathname]);

  useEffect(() => {
    if (!isNew) return;
    // Not at once: Home sends families on to another page, which starts over.
    const remember = setTimeout(() => writeSeen(key, latest), READ_AFTER);
    const hide = setTimeout(() => setSeen(latest), SHOWN_FOR);
    return () => {
      clearTimeout(remember);
      clearTimeout(hide);
    };
  }, [isNew, latest, key]);

  // An open inbox lists it right away.
  useEffect(() => {
    const isLater = before.current > 0 && latest > before.current;
    before.current = Math.max(before.current, latest);
    if (isLater && pathname === INBOX) router.refresh();
  }, [latest, pathname, router]);

  function close() {
    writeSeen(key, latest);
    setSeen(latest);
  }

  return (
    <>
      <Link
        href={INBOX}
        title="Messages"
        aria-label={unread > 0 ? `Messages, ${unread} new` : "Messages"}
        className={`relative ${className}`}
      >
        <Icon name="mail" className="size-5" />
        <UnreadCount isCorner />
      </Link>
      <div role="status" className="mail-note fixed top-20 right-4 z-40">
        {isNew && (
          <div
            className={`flex items-center gap-3 p-3 text-zinc-950 shadow-lg dark:text-zinc-50 ${boxClass}`}
          >
            <span className="flex size-10 items-center justify-center rounded-full bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200">
              <Icon name="mail" className="size-5" />
            </span>
            <Link
              href={INBOX}
              onClick={close}
              className="rounded focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              <span className="block text-sm font-semibold">New message</span>
              <span className={`block ${mutedClass}`}>
                You have {shorten(unread)} unread.{" "}
                <span className="underline">Open</span>
              </span>
            </Link>
            <button
              type="button"
              aria-label="Close"
              onClick={close}
              className="size-9 cursor-pointer rounded-lg hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900"
            >
              ×
            </button>
          </div>
        )}
      </div>
    </>
  );
}
