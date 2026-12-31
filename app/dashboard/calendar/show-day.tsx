"use client";

/** The calendar on the same page listens for this and goes to the day. */
export const SHOW_DAY = "portal:show-day";

/** A button that opens a date on the calendar above. */
export default function ShowDay({
  day,
  title,
}: {
  day: string;
  /** What's on that day, for screen readers. */
  title: string;
}) {
  return (
    <button
      type="button"
      aria-label={`Show ${title} on the calendar`}
      onClick={() =>
        window.dispatchEvent(new CustomEvent(SHOW_DAY, { detail: day }))
      }
      className="cursor-pointer rounded text-blue-600 hover:underline focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-blue-400"
    >
      Show on calendar
    </button>
  );
}
