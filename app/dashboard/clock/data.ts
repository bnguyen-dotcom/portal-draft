import { visibleSchools } from "../../lib/access";
import { hasPeriods } from "../../lib/attendance-kinds";
import { query } from "../../lib/db";
import { today } from "../../lib/school-calendar";
import type { User } from "../../lib/session";
import {
  bells,
  loadClasses,
  loadNames,
  loadYears,
  type ScheduledClass,
} from "../calendar/data";
import {
  addDays,
  type Bells,
  createCalendar,
  meets,
  periodStart,
  weekdayOf,
} from "../calendar/days";
import { breaksFor, isForClass, toMinutes } from "../calendar/timetable";
import {
  type BellRow,
  gradesBetween,
  rowGrades,
  rowName,
  rowsFromSimple,
} from "../schools/bell-rows";
import type { ClockData, Slot, Track } from "./status";

/** How far ahead to look for the next school day, past a summer break. */
const DAYS_AHEAD = 100;

const formatRoom = (room: string | null) =>
  room && /^\d/.test(room) ? `Room ${room}` : room;

const toSlot = (row: BellRow, detail: string): Slot => ({
  name: rowName(row),
  detail,
  start: toMinutes(row.start),
  end: toMinutes(row.end),
});

/** One person's own day: their classes, and the breaks between them. */
function personalSlots(classes: ScheduledClass[], index: number) {
  const allDay = classes.filter(({ period }) => period === null);
  const byPeriod = classes.filter(
    (item) => item.period !== null && meets(item, item.period, index),
  );
  const slots: Slot[] = [];
  if (allDay.length > 0) {
    const [{ detail, room }] = allDay;
    const where = [detail, formatRoom(room)].filter(Boolean).join(", ");
    slots.push(...breaksFor(allDay).map((row) => toSlot(row, where)));
  }
  for (const item of byPeriod) {
    const detail = [item.course_name, formatRoom(item.room)]
      .filter(Boolean)
      .join(", ");
    const row = item.rows?.find(
      (other) => other.period === item.period && isForClass(other, item),
    );
    if (row) slots.push(toSlot(row, detail));
    else if (!item.rows) {
      const start = periodStart(item, item.period!);
      const end = start + item.class_minutes;
      slots.push({ name: `Period ${item.period}`, detail, start, end });
    }
  }
  if (byPeriod.length > 0) {
    const [first] = byPeriod;
    const breaks = first.rows
      ? breaksFor(byPeriod)
      : rowsFromSimple(first, 12).filter(({ period }) => period === null);
    slots.push(...breaks.map((row) => toSlot(row, "")));
  }
  return slots;
}

function personalTracks(classes: ScheduledClass[]): Track[] {
  return [...Map.groupBy(classes, ({ student }) => student)].map(
    ([student, own]) => ({
      id: student || "me",
      name: student || "Your day",
      detail: "",
      days: [personalSlots(own, 0), personalSlots(own, 1)],
    }),
  );
}

const gradeRange = (grades: string[]) =>
  grades.length > 1
    ? `Grades ${grades[0]}–${grades.at(-1)}`
    : `Grade ${grades[0]}`;

/** Every school this person can see, with K–8 schools in two parts. */
async function schoolTracks(user: User): Promise<Track[]> {
  const params: unknown[] = [];
  const { rows } = await query<
    Bells & {
      school_id: string;
      school_name: string;
      lowest_grade: string | null;
      highest_grade: string | null;
      bell_source: "simple" | "rows";
      period_rows: BellRow[];
      day_rows: BellRow[];
      periods: number;
    }
  >(
    `SELECT sc.school_id, sc.school_name, sc.lowest_grade, sc.highest_grade,
       sc.bell_source, sc.period_rows, sc.day_rows, ${bells},
       coalesce((SELECT max(c.period) FROM public.classes c
         WHERE c.school_id = sc.school_id
           AND c.school_year = (SELECT max(school_year) FROM public.classes)
       ), 6)::int AS periods
     FROM public.schools sc
     WHERE ${visibleSchools(user, "sc.school_id", params)}
     ORDER BY sc.school_name`,
    params,
  );
  return rows.flatMap((school) => {
    const grades = gradesBetween(school.lowest_grade, school.highest_grade);
    const older = grades.filter(hasPeriods);
    const younger = grades.filter((grade) => !hasPeriods(grade));
    const byPeriod =
      school.bell_source === "rows"
        ? school.period_rows
        : rowsFromSimple(school, school.periods);
    const onDay = (index: number) =>
      byPeriod
        .filter(({ period }) => period === null || meets(school, period, index))
        .map((row) => toSlot(row, rowGrades(row)));
    const daily = school.day_rows.map((row) => toSlot(row, rowGrades(row)));
    const track = (part: string, own: string[], days: Track["days"]) =>
      own.length === 0
        ? []
        : [
            {
              id: `${school.school_id} ${part}`,
              name: school.school_name,
              detail: gradeRange(own),
              days,
            },
          ];
    return [
      ...track("day", younger, [daily, daily]),
      ...track("periods", older, [onDay(0), onDay(1)]),
    ];
  });
}

/** What the clock needs for this person, or for one of their children. */
export async function loadClock(
  user: User,
  studentId?: string,
): Promise<ClockData> {
  const isPersonal = ["classes", "family"].includes(user.scope.type);
  const [years, names, tracks] = await Promise.all([
    loadYears(user),
    loadNames(user),
    isPersonal
      ? loadClasses(user, studentId).then(personalTracks)
      : schoolTracks(user),
  ]);
  const calendar = createCalendar({ years, names });
  const first = today();
  const schoolDays: ClockData["schoolDays"] = [];
  const off: ClockData["off"] = {};
  for (let ahead = 0; ahead < DAYS_AHEAD; ahead++) {
    const day = addDays(first, ahead);
    const schoolDay = calendar.schoolDay(day);
    if (schoolDay) {
      schoolDays.push({ day, index: schoolDay.index });
      continue;
    }
    const event = calendar
      .events(day)
      .find(({ kind }) => kind === "closed" || kind === "holiday");
    const isWeekend = [0, 6].includes(weekdayOf(day));
    if (event) off[day] = event.label;
    else if (isWeekend) off[day] = "Weekend";
  }
  return { tracks, schoolDays, off };
}
