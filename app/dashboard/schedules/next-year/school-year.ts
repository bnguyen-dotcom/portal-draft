import { addDays, holidaysIn, weekdayOf } from "../../calendar/days";

/** School years run from July, as in "2027-2028". */
export const schoolYearOf = (day: string) => {
  const year = Number(day.slice(0, 4)) - (day.slice(5, 7) < "07" ? 1 : 0);
  return `${year}-${year + 1}`;
};

/** 52 weeks, so the same weekday a year later. */
const YEAR = 364;

/** This year's first and last days, a year later. */
export const suggestDates = (days: string[]) =>
  days.length > 0
    ? { first: addDays(days[0], YEAR), last: addDays(days.at(-1)!, YEAR) }
    : null;

/**
 * The days of a new school year: every weekday but holidays, days the
 * district has already named as days off, and this year's breaks a year later.
 */
export function planSchoolDays(
  first: string,
  last: string,
  thisYear: string[],
  daysOff: ReadonlySet<string>,
) {
  const taught = new Set(thisYear);
  const isHoliday = (day: string) => holidaysIn(+day.slice(0, 4)).has(day);
  const [from, to] = [thisYear[0] ?? "", thisYear.at(-1) ?? ""];
  const days: string[] = [];
  for (let day = first; day <= last; day = addDays(day, 1)) {
    if ([0, 6].includes(weekdayOf(day)) || daysOff.has(day)) continue;
    const before = addDays(day, -YEAR);
    // School met on that holiday this year, such as Columbus Day.
    const wasOpen = taught.has(before);
    const wasBreak =
      before > from && before < to && !wasOpen && !isHoliday(before);
    if (wasBreak) continue;
    if (isHoliday(day) && !meetsOn(day, thisYear, taught)) continue;
    days.push(day);
  }
  return days;
}

/** Whether school met on the same holiday this year. */
function meetsOn(day: string, thisYear: string[], taught: ReadonlySet<string>) {
  const name = holidaysIn(+day.slice(0, 4)).get(day);
  const years = new Set(thisYear.map((item) => +item.slice(0, 4)));
  return [...years].some((year) =>
    [...holidaysIn(year)].some(
      ([date, label]) => label === name && taught.has(date),
    ),
  );
}

/** Fall ends with the last school day of the year it starts in. */
export function splitTerms(days: string[]) {
  const year = days[0]?.slice(0, 4);
  const fall = days.filter((day) => day.startsWith(year));
  const spring = days.filter((day) => !day.startsWith(year));
  // Grades stay open for four weeks in winter, and two in summer.
  return [
    { term: "fall", days: fall, open: 28 },
    { term: "spring", days: spring, open: 14 },
  ].flatMap(({ term, days: own, open }) =>
    own.length > 0
      ? [
          {
            term,
            from_day: own[0],
            to_day: own.at(-1)!,
            closes_on: addDays(own.at(-1)!, open),
          },
        ]
      : [],
  );
}
