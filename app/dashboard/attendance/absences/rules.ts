// Used in the browser too, so this can't import anything about the session.

export const parts = {
  all_day: "All day",
  late: "Arriving late",
  early: "Leaving early",
  middle: "Leaving and coming back",
} as const;
export type Part = keyof typeof parts;
export const isPart = (value: unknown): value is Part =>
  typeof value === "string" && Object.hasOwn(parts, value);

export const hasLeaving = (part: Part) => part === "early" || part === "middle";
export const hasArriving = (part: Part) => part === "late" || part === "middle";

/**
 * Reasons in a family's words, with the legal excuse the office would usually
 * choose. Without one, the office has to decide.
 */
export const reasons = {
  sick: {
    label: "Sick, or a mental health day",
    excuse: "Illness or mental health",
  },
  appointment: {
    label: "Doctor, dentist or other health appointment",
    excuse: "Medical or dental appointment",
  },
  funeral: { label: "Funeral or grieving", excuse: "Funeral or grieving" },
  culture: {
    label: "Cultural ceremony or event",
    excuse: "Cultural ceremony or event",
  },
  religion: {
    label: "Religious holiday or event",
    excuse: "Personal reasons approved by principal",
  },
  court: {
    label: "Court appearance",
    excuse: "Personal reasons approved by principal",
  },
  military: {
    label: "Time with a family member on active duty",
    excuse: "Family member on active duty",
  },
  trip: { label: "Family trip", excuse: "" },
  other: { label: "Something else", excuse: "" },
} as const;
export type Reason = keyof typeof reasons;
export const isReason = (value: unknown): value is Reason =>
  typeof value === "string" && Object.hasOwn(reasons, value);

/** What the office can do with a report. */
export const decisions = {
  excused: "Excuse it",
  unexcused: "Mark it unexcused",
  no_change: "Don't change attendance",
} as const;
export type Decision = keyof typeof decisions;
export const isDecision = (value: unknown): value is Decision =>
  typeof value === "string" && Object.hasOwn(decisions, value);

export type Status = "new" | Decision | "cancelled";
export const statuses: Record<Status, string> = {
  new: "Waiting for the office",
  excused: "Excused",
  unexcused: "Unexcused",
  no_change: "Attendance not changed",
  cancelled: "Cancelled",
};

/** How far back and ahead families can report, in days. */
export const DAYS_BACK = 30;
export const DAYS_AHEAD = 120;
/** The most days from the first to the last. */
export const MAX_SPAN = 31;
export const MAX_NOTE = 1000;
export const MAX_REPLY = 500;
export const MAX_NOTES = 3;
export const MAX_NOTE_MB = 25;

export const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

const formatDay = (day: string) =>
  new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(day));

/** Such as "Mon, Jan 4, 2027" or a range. */
export const formatDays = (first: string, last: string) =>
  first === last
    ? formatDay(first)
    : `${formatDay(first)} to ${formatDay(last)}`;

/** "13:05" as "1:05 PM". */
function formatTime(time: string) {
  const [hour, minute] = time.split(":");
  const number = Number(hour);
  return `${number % 12 || 12}:${minute} ${number < 12 ? "AM" : "PM"}`;
}

/** Such as "Leaving early, at 1:05 PM". */
export function describePart(
  part: Part,
  leaves: string | null,
  arrives: string | null,
) {
  if (part === "middle" && leaves && arrives) {
    return `Out from ${formatTime(leaves)} to ${formatTime(arrives)}`;
  }
  const time = leaves ?? arrives;
  return time ? `${parts[part]}, at ${formatTime(time)}` : parts[part];
}
