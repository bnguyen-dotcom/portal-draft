import { addDays, addMonths } from "./days";

/** How far ahead to announce things. `max` is how many of each is allowed. */
export const noticeUnits = {
  days: { label: "days", max: 90 },
  weeks: { label: "weeks", max: 52 },
  months: { label: "months", max: 12 },
} as const;

export type NoticeUnit = keyof typeof noticeUnits;
export type Notice = { count: number; unit: NoticeUnit };

export const isNotice = (count: unknown, unit: unknown) =>
  typeof unit === "string" &&
  Object.hasOwn(noticeUnits, unit) &&
  Number.isInteger(count) &&
  Number(count) >= 1 &&
  Number(count) <= noticeUnits[unit as NoticeUnit].max;

/** The last day a range covers. */
export const noticeEnd = (today: string, { count, unit }: Notice) =>
  unit === "months"
    ? addMonths(today, count)
    : addDays(today, count * (unit === "weeks" ? 7 : 1));
