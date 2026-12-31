import Link from "next/link";
import type { CalendarEvent } from "./days";

export const icons = {
  holiday: "★",
  closed: "✕",
  birthday: "🎂",
  school: "●",
  event: "◆",
  due: "✎",
};
export const eventColors: Record<CalendarEvent["kind"], string> = {
  holiday: "bg-red-100 text-red-900 dark:bg-red-950 dark:text-red-200",
  closed: "bg-amber-100 text-amber-950 dark:bg-amber-950 dark:text-amber-100",
  birthday: "bg-pink-100 text-pink-900 dark:bg-pink-950 dark:text-pink-200",
  school: "bg-green-100 text-green-900 dark:bg-green-950 dark:text-green-200",
  due: "bg-violet-100 text-violet-900 dark:bg-violet-950 dark:text-violet-200",
  event: "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-200",
};

export const doneColor =
  "bg-zinc-100 text-zinc-600 dark:bg-zinc-900 dark:text-zinc-400";
export const isDone = ({ state }: CalendarEvent) => state === "done";

export default function EventLabel({
  event,
  dates,
  isPlain = false,
}: {
  event: CalendarEvent;
  dates?: string;
  /** Leaves out the link, for inside a button. */
  isPlain?: boolean;
}) {
  const { kind, label, href, state } = event;
  const className = `inline-block rounded-md px-2 py-0.5 text-sm font-medium ${
    isDone(event) ? doneColor : eventColors[kind]
  }`;
  const content = (
    <>
      <span aria-hidden="true">{isDone(event) ? "✓" : icons[kind]}</span>{" "}
      {dates && `${dates}: `}
      {label}
      {isDone(event) && " · Done"}
      {state === "late" && (
        <span className="font-bold text-red-700 dark:text-red-300">
          {" "}
          · Past due
        </span>
      )}
    </>
  );
  return href && !isPlain ? (
    <Link
      href={href}
      className={`${className} hover:underline focus-visible:outline-2 focus-visible:outline-blue-600`}
    >
      {content}
    </Link>
  ) : (
    <span className={className}>{content}</span>
  );
}
