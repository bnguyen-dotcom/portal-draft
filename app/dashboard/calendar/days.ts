/** Calendar dates, as "YYYY-MM-DD". Used by the browser and the server. */
const DAY = 24 * 60 * 60 * 1000;
const toTime = (day: string) => Date.parse(`${day}T00:00:00Z`);
const toDay = (time: number) => new Date(time).toISOString().slice(0, 10);

export const daysBetween = (from: string, to: string) =>
  Math.round((toTime(to) - toTime(from)) / DAY);

export const addDays = (day: string, count: number) =>
  toDay(toTime(day) + count * DAY);

/** 0 is Sunday. */
export const weekdayOf = (day: string) => new Date(toTime(day)).getUTCDay();
const isWeekday = (day: string) => ![0, 6].includes(weekdayOf(day));

export const formatDay = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(
    toTime(day),
  );

/** The same date in another month, or that month's last day. */
export function addMonths(day: string, count: number) {
  const [year, month, date] = day.split("-").map(Number);
  const last = new Date(Date.UTC(year, month + count, 0)).getUTCDate();
  return toDay(Date.UTC(year, month - 1 + count, Math.min(date, last)));
}

const pad = (value: number) => String(value).padStart(2, "0");

/** The nth weekday of a month, or the last one if `nth` is 0. */
function nthWeekday(year: number, month: number, weekday: number, nth: number) {
  if (nth === 0) {
    const last = toDay(Date.UTC(year, month, 0));
    return addDays(last, -((weekdayOf(last) - weekday + 7) % 7));
  }
  const first = `${year}-${pad(month)}-01`;
  const offset = (weekday - weekdayOf(first) + 7) % 7;
  return addDays(first, offset + (nth - 1) * 7);
}

/** Federal holidays, and California's César Chávez Day, by date. */
export function holidaysIn(year: number) {
  const holidays = new Map<string, string>();
  // When one falls on a weekend, government offices close on the nearest
  // weekday, which for New Year's Day can be in the year before.
  const fixed = (inYear: number, monthDay: string, name: string) => {
    const day = `${inYear}-${monthDay}`;
    const observed =
      { 0: addDays(day, 1), 6: addDays(day, -1) }[weekdayOf(day)] ?? null;
    if (inYear === year) holidays.set(day, name);
    if (observed?.startsWith(`${year}-`)) {
      holidays.set(observed, `${name} (observed)`);
    }
  };
  fixed(year, "01-01", "New Year's Day");
  fixed(year + 1, "01-01", "New Year's Day");
  holidays.set(nthWeekday(year, 1, 1, 3), "Martin Luther King Jr. Day");
  holidays.set(nthWeekday(year, 2, 1, 3), "Presidents' Day");
  holidays.set(`${year}-03-31`, "César Chávez Day");
  holidays.set(nthWeekday(year, 5, 1, 0), "Memorial Day");
  fixed(year, "06-19", "Juneteenth");
  fixed(year, "07-04", "Independence Day");
  holidays.set(nthWeekday(year, 9, 1, 1), "Labor Day");
  holidays.set(
    nthWeekday(year, 10, 1, 2),
    "Columbus Day / Indigenous Peoples' Day",
  );
  fixed(year, "11-11", "Veterans Day");
  holidays.set(nthWeekday(year, 11, 4, 4), "Thanksgiving Day");
  fixed(year, "12-25", "Christmas Day");
  return holidays;
}

export type CalendarEvent = {
  kind: "holiday" | "closed" | "birthday" | "school" | "event" | "due";
  label: string;
  /** For work a student was given: its page, and how it's going. */
  href?: string;
  state?: WorkState;
};

/** Done means it's handed in, graded or excused. */
export type WorkState = "todo" | "late" | "done";

export type SchoolDay = { schoolYear: string; /** From 0. */ index: number };

export type SchoolYear = { name: string; days: string[] };

function nameBreak(days: string[]) {
  if (days.length < 4) return "No school";
  const has = (monthDay: string) => days.some((day) => day.endsWith(monthDay));
  if (has("-12-25") || has("-12-24") || has("-01-01")) return "Winter break";
  if (
    days.some(
      (day) => holidaysIn(+day.slice(0, 4)).get(day) === "Thanksgiving Day",
    )
  ) {
    return "Thanksgiving break";
  }
  return ["03", "04"].includes(days[0].slice(5, 7))
    ? "Spring break"
    : "No school";
}

export type SchoolEvent = { label: string; from: string; to: string };

/** Works out what happens on any date. */
export function createCalendar({
  years,
  birthday = null,
  names = {},
  schoolEvents = [],
  work = [],
}: {
  years: SchoolYear[];
  /** "MM-DD" */
  birthday?: string | null;
  /** What the district calls a day off, by date. */
  names?: Record<string, string>;
  schoolEvents?: SchoolEvent[];
  /** Assignments, on the day they're due. */
  work?: { day: string; label: string; href?: string; state?: WorkState }[];
}) {
  const due = new Map<string, CalendarEvent[]>();
  for (const { day, ...item } of work) {
    due.set(day, [...(due.get(day) ?? []), { kind: "due", ...item }]);
  }
  const schoolDays = new Map<string, SchoolDay>();
  const closed = new Map<string, string>();
  const school = new Map<string, string>();
  const sorted = years
    .filter(({ days }) => days.length > 0)
    .sort((a, b) => (a.days[0] < b.days[0] ? -1 : 1));

  sorted.forEach(({ name, days }, position) => {
    days.forEach((day, index) =>
      schoolDays.set(day, { schoolYear: name, index }),
    );
    school.set(days[0], "First day of school");
    school.set(days[days.length - 1], "Last day of school");

    let gap: string[] = [];
    for (
      let day = days[0];
      day <= days[days.length - 1];
      day = addDays(day, 1)
    ) {
      if (!isWeekday(day)) continue;
      if (!schoolDays.has(day)) {
        gap.push(day);
        continue;
      }
      const label = gap.length > 0 && nameBreak(gap);
      if (label) {
        for (const missed of gap) closed.set(missed, names[missed] ?? label);
      }
      gap = [];
    }
    // Until next year's calendar is in, only June and July are sure to be off.
    const last = days[days.length - 1];
    const next = sorted[position + 1]?.days[0] ?? `${last.slice(0, 4)}-08-01`;
    for (let day = addDays(last, 1); day < next; day = addDays(day, 1)) {
      if (isWeekday(day)) closed.set(day, "Summer break");
    }
  });

  const holidays = new Map<number, Map<string, string>>();
  const holidayOn = (day: string) => {
    const year = Number(day.slice(0, 4));
    if (!holidays.has(year)) holidays.set(year, holidaysIn(year));
    return holidays.get(year)!.get(day);
  };
  const isBirthday = (day: string) => {
    if (!birthday) return false;
    if (day.slice(5) === birthday) return true;
    // Someone born on February 29 celebrates a day early in other years.
    return (
      birthday === "02-29" &&
      day.endsWith("-02-28") &&
      addDays(day, 1).endsWith("-03-01")
    );
  };

  return {
    schoolDay: (day: string) => schoolDays.get(day),
    events(day: string): CalendarEvent[] {
      const events: CalendarEvent[] = [];
      if (isBirthday(day))
        events.push({ kind: "birthday", label: "Your birthday" });
      const holiday = holidayOn(day);
      const closure = closed.get(day);
      if (holiday) {
        const label =
          closure === "No school" ? `${holiday} (no school)` : holiday;
        events.push({ kind: "holiday", label });
      }
      if (closure && !(holiday && closure === "No school")) {
        events.push({ kind: "closed", label: closure });
      }
      const milestone = school.get(day);
      if (milestone) events.push({ kind: "school", label: milestone });
      for (const { label, from, to } of schoolEvents) {
        if (from <= day && day <= to) events.push({ kind: "event", label });
      }
      return [...events, ...(due.get(day) ?? [])];
    },
  };
}
export type Calendar = ReturnType<typeof createCalendar>;

export type EventRun = CalendarEvent & { from: string; to: string };

/** Everything between two dates, with each break as one entry. */
export function listEvents(calendar: Calendar, from: string, to: string) {
  const runs: EventRun[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    for (const event of calendar.events(day)) {
      const open = runs.findLast(
        (run) =>
          run.label === event.label &&
          run.kind === event.kind &&
          ["closed", "event"].includes(run.kind) &&
          run.to < day,
      );
      const gap = open ? toTime(day) - toTime(open.to) : Infinity;
      const isNext = gap === DAY || (gap === 3 * DAY && weekdayOf(day) === 1);
      if (open && isNext) open.to = day;
      else runs.push({ ...event, from: day, to: day });
    }
  }
  return runs;
}

export type Bells = {
  bell_schedule: "daily" | "odd_even";
  /** "HH:MM", or with seconds. */
  first_class_at: string;
  class_minutes: number;
  passing_minutes: number;
  lunch_minutes: number;
  /** How many classes there are before lunch. */
  lunch_after: number;
};

/** Whether a period meets on the school year's nth day (from 0). */
export const meets = (
  bells: Pick<Bells, "bell_schedule">,
  period: number,
  index: number,
) => bells.bell_schedule === "daily" || period % 2 !== index % 2;

export function formatTime(minutes: number) {
  const hour = Math.floor(minutes / 60) % 24;
  return `${hour % 12 || 12}:${pad(minutes % 60)} ${hour < 12 ? "AM" : "PM"}`;
}

/** "18:30" or "18:30:00" as "6:30 PM". */
export function formatClock(time: string) {
  const [hour, minute] = time.split(":").map(Number);
  return formatTime(hour * 60 + minute);
}

/** When a period starts, in minutes, allowing for lunch. */
export function periodStart(bells: Bells, period: number) {
  const isDaily = bells.bell_schedule === "daily";
  const slot = isDaily ? period - 1 : Math.floor((period - 1) / 2);
  const [hour, minute] = bells.first_class_at.split(":").map(Number);
  return (
    hour * 60 +
    minute +
    slot * (bells.class_minutes + bells.passing_minutes) +
    (slot >= bells.lunch_after ? bells.lunch_minutes : 0)
  );
}

export function periodTime(bells: Bells, period: number) {
  const start = periodStart(bells, period);
  return `${formatTime(start)} – ${formatTime(start + bells.class_minutes)}`;
}
