"use client";

import { useEffect, useRef, useState } from "react";
import { inputClass, mutedClass } from "../grades/styles";
import { saveNotice } from "./actions";
import type { Work } from "./data";
import {
  type Calendar,
  type CalendarEvent,
  daysBetween,
  formatDay,
  listEvents,
} from "./days";
import EventLabel from "./event-label";
import {
  isNotice,
  type Notice,
  noticeEnd,
  type NoticeUnit,
  noticeUnits,
} from "./notice";

/** How many show before the rest are folded away. */
const SHOWN = 8;

type Item = CalendarEvent & { from: string; to: string };

function countdown(today: string, day: string) {
  const days = daysBetween(today, day);
  if (days <= 0) return "Today";
  return days === 1 ? "Tomorrow" : `In ${days} days`;
}

const formatDate = (day: string) =>
  formatDay(day, { weekday: "short", month: "short", day: "numeric" });

function List({ items, today }: { items: Item[]; today: string }) {
  return (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
      {items.map((item, index) => (
        <li
          key={index}
          className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-2"
        >
          <EventLabel event={item} />
          <span className="text-sm">
            <span className="font-medium">{countdown(today, item.from)}</span>
            <span className="text-zinc-600 dark:text-zinc-400">
              {" · "}
              {item.kind === "due" && "Due "}
              {formatDate(item.from)}
              {item.to !== item.from && ` – ${formatDate(item.to)}`}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

/** What's coming up soon. Each person chooses how soon that is. */
export default function Announcements({
  calendar,
  work,
  today,
  saved,
}: {
  calendar: Calendar;
  work: Work[];
  today: string;
  saved: Notice;
}) {
  const [notice, setNotice] = useState(saved);
  const [text, setText] = useState(String(saved.count));
  const [hasFailed, setHasFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function change(count: number, unit: NoticeUnit) {
    if (!isNotice(count, unit)) return;
    const next = { count, unit };
    setNotice(next);
    // Waits for a pause, so stepping from 1 to 5 saves once.
    clearTimeout(timer.current);
    timer.current = setTimeout(async () => {
      setHasFailed(!(await saveNotice(next).catch(() => false)));
    }, 500);
  }

  const end = noticeEnd(today, notice);
  const items: Item[] = [
    ...listEvents(calendar, today, end).filter(({ kind }) => kind !== "due"),
    // Work that's handed in or graded has nothing left to do.
    ...work
      .filter(
        ({ day, state }) => state !== "done" && day >= today && day <= end,
      )
      .map(({ day, ...item }) => ({
        kind: "due" as const,
        ...item,
        from: day,
        to: day,
      })),
  ].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));

  return (
    <section className="mt-6 border-t border-zinc-200 pt-5 dark:border-zinc-800">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-lg font-semibold">Announcements</h3>
        <div
          role="group"
          aria-label="How far ahead to look"
          className="flex items-center gap-2 text-sm"
        >
          Show the next
          <input
            type="number"
            aria-label="How many"
            min={1}
            max={noticeUnits[notice.unit].max}
            value={text}
            onChange={(event) => {
              setText(event.target.value);
              change(Number(event.target.value), notice.unit);
            }}
            // An empty or impossible number goes back to the one in use.
            onBlur={() => setText(String(notice.count))}
            className={`w-16 ${inputClass}`}
          />
          <select
            aria-label="Days, weeks or months"
            value={notice.unit}
            onChange={(event) => {
              const unit = event.target.value as NoticeUnit;
              const count = Math.min(notice.count, noticeUnits[unit].max);
              setText(String(count));
              change(count, unit);
            }}
            className={inputClass}
          >
            {Object.entries(noticeUnits).map(([unit, { label }]) => (
              <option key={unit} value={unit}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>
      {hasFailed && (
        <p role="alert" className="text-sm text-red-600 dark:text-red-400">
          Couldn&apos;t save this range, so it may go back next time.
        </p>
      )}
      {items.length === 0 ? (
        <p className={mutedClass}>Nothing is coming up by {formatDate(end)}.</p>
      ) : (
        <List items={items.slice(0, SHOWN)} today={today} />
      )}
      {items.length > SHOWN && (
        <details className="mt-1">
          <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
            Show {items.length - SHOWN} more
          </summary>
          <List items={items.slice(SHOWN)} today={today} />
        </details>
      )}
    </section>
  );
}
