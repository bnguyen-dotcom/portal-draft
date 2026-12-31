import { type BellRow, isFor } from "../schools/bell-rows";
import type { ScheduledClass } from "./data";
import { type Calendar as SchoolCalendar, meets } from "./days";

export type Meeting = {
  student: string;
  allDay: boolean;
  classes: ScheduledClass[];
};

/** The classes that meet on a date, for each child. */
export function classesOn(
  calendar: SchoolCalendar,
  classes: ScheduledClass[],
  day: string,
): Meeting[] {
  const schoolDay = calendar.schoolDay(day);
  if (!schoolDay) return [];
  const meetings = new Map<string, Meeting>();
  for (const item of classes) {
    if (item.school_year !== schoolDay.schoolYear) continue;
    if (item.period !== null && !meets(item, item.period, schoolDay.index)) {
      continue;
    }
    const allDay = item.period === null;
    const key = `${item.student} ${allDay}`;
    const meeting = meetings.get(key) ?? {
      student: item.student,
      allDay,
      classes: [],
    };
    meeting.classes.push(item);
    meetings.set(key, meeting);
  }
  return [...meetings.values()];
}

export const toMinutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

export const isForClass = (row: BellRow, { grades }: ScheduledClass) =>
  grades.length === 0 || grades.some((grade) => isFor(row, grade));

/** Lunch, recess and so on, for the grades in these classes. */
export const breaksFor = (classes: ScheduledClass[]) =>
  (classes[0].rows ?? []).filter(
    (row) =>
      row.period === null && classes.some((item) => isForClass(row, item)),
  );
