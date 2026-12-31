import { type Bells, formatClock, periodStart } from "../calendar/days";

/** One line of a school's day. Used by both the browser and the server. */
export type BellRow = {
  /** A class period, or null for something else, such as lunch. */
  period: number | null;
  /** What it is, when it isn't a period. */
  label: string | null;
  /** "HH:MM" */
  start: string;
  end: string;
  /** The grades it's for, or null for all of them. */
  from: string | null;
  to: string | null;
};

export const allGrades = [
  "TK",
  "K",
  ...Array.from({ length: 12 }, (_, i) => `${i + 1}`),
];
const rank = (grade: string) => allGrades.indexOf(grade);

/** The grades between two others. */
export function gradesBetween(from: string | null, to: string | null) {
  const first = from === null ? 1 : rank(from);
  const last = to === null ? allGrades.length - 1 : rank(to);
  return allGrades.slice(Math.max(first, 0), last + 1);
}

export const isFor = (row: BellRow, grade: string) =>
  row.from === null ||
  row.to === null ||
  (rank(row.from) <= rank(grade) && rank(grade) <= rank(row.to));

const shareGrades = (a: BellRow, b: BellRow) =>
  allGrades.some((grade) => isFor(a, grade) && isFor(b, grade));

export const rowName = (row: BellRow) =>
  row.period === null ? row.label! : `Period ${row.period}`;

export const rowTime = ({ start, end }: BellRow) =>
  `${formatClock(start)} – ${formatClock(end)}`;

export const rowGrades = ({ from, to }: BellRow) =>
  from === null || to === null
    ? ""
    : from === to
      ? `Grade ${from}`
      : `Grades ${from}–${to}`;

const isTime = (value: unknown): value is string =>
  typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);

/**
 * Checks rows sent by the form and sorts them by time, or says what's wrong.
 * With `schedule`, rows can be periods.
 */
export function readRows(
  json: string,
  grades: string[],
  schedule: Bells["bell_schedule"] | null,
): { rows: BellRow[]; problem?: never } | { problem: string; rows?: never } {
  let sent: unknown;
  try {
    sent = JSON.parse(json);
  } catch {}
  if (!Array.isArray(sent)) return { problem: "That request isn't valid." };
  if (sent.length > 40) return { problem: "Use up to 40 rows." };

  const rows: BellRow[] = [];
  for (const [index, item] of sent.entries()) {
    const { period, label, start, end, from, to } = (item ?? {}) as Record<
      string,
      unknown
    >;
    const where = `Row ${index + 1}`;
    const text =
      typeof label === "string" ? label.replace(/\s+/g, " ").trim() : "";
    const isPeriod = period !== null && period !== undefined;
    if (
      isPeriod &&
      (!schedule ||
        !Number.isInteger(period) ||
        Number(period) < 1 ||
        Number(period) > 12)
    ) {
      return { problem: `${where}: choose a period from 1 to 12.` };
    }
    if (!isPeriod && (!text || text.length > 40)) {
      return { problem: `${where}: enter a name, up to 40 characters.` };
    }
    if (!isTime(start) || !isTime(end)) {
      return { problem: `${where}: enter when it starts and ends.` };
    }
    if (end <= start)
      return { problem: `${where}: it has to end after it starts.` };
    const hasGrades = Boolean(from) || Boolean(to);
    if (hasGrades) {
      const isKnown = [from, to].every(
        (grade) => typeof grade === "string" && grades.includes(grade),
      );
      if (!isKnown || rank(from as string) > rank(to as string)) {
        return { problem: `${where}: choose grades from lowest to highest.` };
      }
    }
    rows.push({
      period: isPeriod ? Number(period) : null,
      label: isPeriod ? null : text,
      start,
      end,
      from: hasGrades ? (from as string) : null,
      to: hasGrades ? (to as string) : null,
    });
  }

  rows.sort(
    (a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end),
  );
  for (const [index, a] of rows.entries()) {
    for (const b of rows.slice(index + 1)) {
      if (!shareGrades(a, b)) continue;
      if (a.period !== null && a.period === b.period) {
        return {
          problem: `Period ${a.period} is there twice for the same grades.`,
        };
      }
      // Odd and even periods meet on different days, so they can share a time.
      const areApart =
        schedule === "odd_even" &&
        a.period !== null &&
        b.period !== null &&
        a.period % 2 !== b.period % 2;
      if (!areApart && b.start < a.end) {
        return {
          problem: `${rowName(a)} (${rowTime(a)}) and ${rowName(b)} (${rowTime(b)}) overlap for the same grades.`,
        };
      }
    }
  }
  return { rows };
}

const toClock = (minutes: number) =>
  `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** The quick setup's times as rows, to start from. */
export function rowsFromSimple(bells: Bells, periods: number): BellRow[] {
  const everyone = { from: null, to: null };
  const rows: BellRow[] = [];
  for (let period = 1; period <= periods; period++) {
    const start = periodStart(bells, period);
    const end = start + bells.class_minutes;
    if (end >= 24 * 60) break;
    rows.push({
      period,
      label: null,
      start: toClock(start),
      end: toClock(end),
      ...everyone,
    });
  }
  // The last period before lunch: with odd and even days, there's one a day.
  const before = bells.lunch_after * (bells.bell_schedule === "daily" ? 1 : 2);
  const last = rows.findIndex(({ period }) => period === before);
  if (last >= 0 && last < rows.length - 1 && bells.lunch_minutes > 0) {
    const start = periodStart(bells, before) + bells.class_minutes;
    rows.splice(last + 1, 0, {
      period: null,
      label: "Lunch",
      start: toClock(start),
      end: toClock(start + bells.lunch_minutes),
      ...everyone,
    });
  }
  return rows;
}

/** An ordinary elementary day, to start from. */
export const typicalDay: BellRow[] = (
  [
    ["Class time", "08:00", "10:00"],
    ["Recess", "10:00", "10:20"],
    ["Class time", "10:20", "12:00"],
    ["Lunch", "12:00", "12:45"],
    ["Class time", "12:45", "14:30"],
  ] as const
).map(([label, start, end]) => ({
  period: null,
  label,
  start,
  end,
  from: null,
  to: null,
}));
