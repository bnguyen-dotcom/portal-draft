/** What's on now and next. Used by both the browser and the server. */

/** Something on the timetable, in minutes from midnight. */
export type Slot = { name: string; detail: string; start: number; end: number };

/** One timetable: a person's own, a child's, or part of a school's. */
export type Track = {
  id: string;
  name: string;
  /** Such as "Grades K–5", for a school with more than one timetable. */
  detail: string;
  /** Odd days, then even days. They're the same if every period meets daily. */
  days: [Slot[], Slot[]];
};

export type ClockData = {
  tracks: Track[];
  /** The school days from today on. `index` counts from the year's first. */
  schoolDays: { day: string; index: number }[];
  /** Why there's no school, by date. */
  off: Record<string, string>;
};

export type Status = {
  title: string;
  detail: string;
  /** What's happening now, in seconds from midnight, for the progress bar. */
  now: { start: number; end: number } | null;
  /** What comes after it, or null if nothing is known to. */
  next: { name: string; day: string; start: number } | null;
};

/** Gaps up to this long are for getting to the next class. */
const PASSING = 15;

const slotsOn = (track: Track, data: ClockData, day: string) => {
  const found = data.schoolDays.find((item) => item.day === day);
  return found ? track.days[found.index % 2] : [];
};

export const hasTimes = ({ days }: Track) => days.some(({ length }) => length);

const join = (values: string[]) => [...new Set(values)].join(" and ");

function describe(slots: Slot[]) {
  const name = join(slots.map((slot) => slot.name));
  const isMixed = new Set(slots.map((slot) => slot.name)).size > 1;
  const detail = join(
    slots
      .map((slot) =>
        isMixed && slot.detail ? `${slot.name}: ${slot.detail}` : slot.detail,
      )
      .filter(Boolean),
  );
  return { name, detail };
}

/** The first thing to start on a day at or after a time. */
function firstFrom(slots: Slot[], minutes: number) {
  const later = slots.filter(({ start }) => start >= minutes);
  if (later.length === 0) return null;
  const start = Math.min(...later.map((slot) => slot.start));
  return {
    start: start * 60,
    ...describe(later.filter((slot) => slot.start === start)),
  };
}

/** What a timetable has on at a time, in seconds from midnight. */
export function statusAt(
  track: Track,
  data: ClockData,
  day: string,
  seconds: number,
): Status {
  const slots = slotsOn(track, data, day);
  const minutes = seconds / 60;
  const current = slots.filter(
    ({ start, end }) => start <= minutes && minutes < end,
  );
  // Different grades can have different things on. The next bell is the first
  // of them to end.
  const ending = current.toSorted((a, b) => a.end - b.end)[0];

  const today = firstFrom(slots, ending ? ending.end : minutes);
  let next: Status["next"] = today && {
    name: today.name,
    day,
    start: today.start,
  };
  if (!next) {
    for (const { day: later } of data.schoolDays) {
      if (later <= day) continue;
      const first = firstFrom(slotsOn(track, data, later), 0);
      if (!first) continue;
      next = { name: first.name, day: later, start: first.start };
      break;
    }
  }

  if (ending) {
    const { name, detail } = describe(current);
    const now = { start: ending.start * 60, end: ending.end * 60 };
    return { title: name, detail, now, next };
  }
  if (slots.length === 0) {
    const reason = data.off[day] ?? "No school today";
    return { title: reason, detail: "", now: null, next };
  }
  const before = slots.filter(({ end }) => end <= minutes);
  if (!today) {
    return {
      title: "School's out",
      detail: "See you next time",
      now: null,
      next,
    };
  }
  if (before.length === 0) {
    return { title: "Before school", detail: "", now: null, next };
  }
  const start = Math.max(...before.map(({ end }) => end)) * 60;
  return {
    title: today.start - start <= PASSING * 60 ? "Passing time" : "Free time",
    detail: "",
    now: { start, end: today.start },
    next,
  };
}

/** Every time something starts or ends on a day, in minutes, in order. */
export const bellsOn = (track: Track, data: ClockData, day: string) =>
  [
    ...new Set(
      slotsOn(track, data, day).flatMap(({ start, end }) => [start, end]),
    ),
  ].sort((a, b) => a - b);

const pad = (value: number) => String(value).padStart(2, "0");

/** "39:05", or "2:05:00" from an hour up. */
export function formatCountdown(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  return hours > 0
    ? `${hours}:${pad(minutes)}:${pad(seconds % 60)}`
    : `${minutes}:${pad(seconds % 60)}`;
}
