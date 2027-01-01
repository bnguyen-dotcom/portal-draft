import { useSyncExternalStore } from "react";

// One check for the whole page, however many places show the number.

export type Unread = {
  /** How many conversations have something new. */
  unread: number;
  /** The newest unread message, to tell when another one has come in. */
  latest: number;
};

const CHECK_EVERY = 30_000;
const none: Unread = { unread: 0, latest: 0 };

let current = none;
let asked = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const listeners = new Set<() => void>();

/** Looks for new messages now, such as after someone has read one. */
export async function checkUnread() {
  if (document.hidden || listeners.size === 0) return;
  const turn = ++asked;
  const found = await fetch("/dashboard/messages/unread")
    .then((response): Unread | Promise<Unread> =>
      response.ok ? response.json() : none,
    )
    // Offline for a moment: keep the number there is.
    .catch(() => null);
  // Only the last answer counts, in case an earlier one was slower.
  if (!found || turn !== asked || listeners.size === 0) return;
  if (found.unread === current.unread && found.latest === current.latest) {
    return;
  }
  current = found;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    timer = setInterval(checkUnread, CHECK_EVERY);
    document.addEventListener("visibilitychange", checkUnread);
    checkUnread();
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearInterval(timer);
    document.removeEventListener("visibilitychange", checkUnread);
    // The next person to sign in here starts from nothing.
    current = none;
  };
}

export const useUnread = () =>
  useSyncExternalStore(
    subscribe,
    () => current,
    () => none,
  );
