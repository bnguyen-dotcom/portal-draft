"use client";

import { useSyncExternalStore } from "react";
import { sizeCookie, type SizedList, toSize, usualSizes } from "./page-size";

const YEAR = 60 * 60 * 24 * 365;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Remembers how many rows they chose, for the next visit too. */
export function saveSize(list: SizedList, size: number) {
  document.cookie = `${sizeCookie(list)}=${size}; path=/dashboard; max-age=${YEAR}; samesite=lax`;
  for (const listener of listeners) listener();
}

function savedSize(list: SizedList) {
  const start = `${sizeCookie(list)}=`;
  const saved = document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(start));
  return toSize(saved?.slice(start.length)) ?? usualSizes[list];
}

/** How many rows to show in lists that are already on the page. */
export const useSavedSize = (list: SizedList) =>
  useSyncExternalStore(
    subscribe,
    () => savedSize(list),
    () => usualSizes[list],
  );
