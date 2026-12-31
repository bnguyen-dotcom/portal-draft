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

export default function EventLabel({
  event,
  dates,
}: {
  event: CalendarEvent;
  dates?: string;
}) {
  return (
    <span
      className={`inline-block rounded-md px-2 py-0.5 text-sm font-medium ${eventColors[event.kind]}`}
    >
      <span aria-hidden="true">{icons[event.kind]}</span>{" "}
      {dates && `${dates}: `}
      {event.label}
    </span>
  );
}
