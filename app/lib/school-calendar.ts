const DAY = 24 * 60 * 60 * 1000;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

/** Today's date in California, as "YYYY-MM-DD". */
export const today = () =>
  new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles" }).format(
    new Date(),
  );

export type Period = { label: string; from: string; to: string };

/**
 * Splits a school year into school months: 20 weekdays each, counting
 * holidays but not the winter vacation (Education Code 37201).
 */
export function schoolMonths(days: string[]): Period[] {
  if (days.length === 0) return [];
  const mondayOf = (day: string) => {
    const time = toTime(day);
    return time - ((new Date(time).getUTCDay() + 6) % 7) * DAY;
  };
  const taught = new Set(days.map(mondayOf));
  const last = mondayOf(days[days.length - 1]);
  const weeks: number[] = [];
  for (let week = mondayOf(days[0]); week <= last; week += 7 * DAY) {
    const monthAndDay = toDay(week).slice(5);
    const isWinter = monthAndDay >= "12-15" || monthAndDay <= "01-10";
    if (taught.has(week) || !isWinter) weeks.push(week);
  }
  const months: Period[] = [];
  for (let start = 0; start < weeks.length; start += 4) {
    const chunk = weeks.slice(start, start + 4);
    months.push({
      label: `Month ${months.length + 1}`,
      from: toDay(chunk[0]),
      to: toDay(chunk[chunk.length - 1] + 4 * DAY),
    });
  }
  return months;
}

export const reportingPeriods = ["P-1", "P-2", "Annual"] as const;
export type ReportingPeriod = (typeof reportingPeriods)[number];

/**
 * The days in a state reporting period: all full school months that end by
 * December 31 (P-1) or April 15 (P-2), or the whole year (Annual).
 */
export function reportingRange(
  days: string[],
  period: ReportingPeriod,
): Period | null {
  if (days.length === 0) return null;
  const from = days[0];
  if (period === "Annual") {
    return { label: period, from, to: days[days.length - 1] };
  }
  const startYear = Number(from.slice(0, 4));
  const limit =
    period === "P-1" ? `${startYear}-12-31` : `${startYear + 1}-04-15`;
  const full = schoolMonths(days).filter((month) => month.to <= limit);
  if (full.length === 0) return null;
  return { label: period, from, to: full[full.length - 1].to };
}
