"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** Sent once someone has read something, so the number can go down. */
export const MESSAGES_READ = "portal:messages-read";
const CHECK_EVERY = 60_000;

/** How many conversations have something new. Shows nothing if none do. */
export default function UnreadCount() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    async function check() {
      if (document.hidden) return;
      const count = await fetch("/dashboard/messages/unread")
        .then((response) => (response.ok ? response.json() : { unread: 0 }))
        .then((data: { unread: number }) => data.unread)
        // Offline for a moment: keep the number there is.
        .catch(() => null);
      if (isCurrent && count !== null) setUnread(count);
    }
    check();
    const timer = setInterval(check, CHECK_EVERY);
    document.addEventListener("visibilitychange", check);
    window.addEventListener(MESSAGES_READ, check);
    return () => {
      isCurrent = false;
      clearInterval(timer);
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener(MESSAGES_READ, check);
    };
  }, [pathname]);

  if (unread === 0) return null;
  return (
    <span className="relative ml-2 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-semibold text-white banner:bg-white banner:text-blue-700">
      {unread}
      <span className="sr-only"> new</span>
    </span>
  );
}
