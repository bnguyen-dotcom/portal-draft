"use client";

import { useUnread } from "./unread-store";

const badgeClass =
  "rounded-full bg-red-600 text-xs font-semibold text-white banner:ring-1 banner:ring-white";

export const shorten = (count: number) => (count > 99 ? "99+" : count);

/** How many conversations have something new. Shows nothing if none do. */
export default function UnreadCount({ isCorner }: { isCorner?: boolean }) {
  const { unread } = useUnread();
  if (unread === 0) return null;
  return isCorner ? (
    // The button it's on says the number already.
    <span
      aria-hidden="true"
      className={`absolute -top-2 -right-2 min-w-5 px-1 py-0.5 text-center ${badgeClass}`}
    >
      {shorten(unread)}
    </span>
  ) : (
    <span className={`relative ml-2 px-2 py-0.5 ${badgeClass}`}>
      {shorten(unread)}
      <span className="sr-only"> new</span>
    </span>
  );
}
