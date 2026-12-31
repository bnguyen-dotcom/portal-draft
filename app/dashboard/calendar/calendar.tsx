"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { inputClass, mutedClass, secondaryClass } from "../grades/styles";
import { rowName, rowTime } from "../schools/bell-rows";
import Announcements from "./announcements";
import type { CalendarData, ScheduledClass } from "./data";
import {
  addDays,
  addMonths,
  type Calendar as SchoolCalendar,
  createCalendar,
  formatDay,
  listEvents,
  periodStart,
  periodTime,
  weekdayOf,
} from "./days";
import {
  breaksFor,
  classesOn,
  isForClass,
  type Meeting,
  toMinutes,
} from "./timetable";
import EventLabel, {
  doneColor,
  eventColors,
  icons,
  isDone,
} from "./event-label";
import { SHOW_DAY } from "./show-day";

const views = { day: "Day", week: "Week", month: "Month" } as const;
type View = keyof typeof views;

/** How many years the menu goes back and ahead. */
const YEARS = 10;
const months = Array.from({ length: 12 }, (_, index) =>
  formatDay(`2024-${String(index + 1).padStart(2, "0")}-01`, { month: "long" }),
);

const longDay = (day: string) =>
  formatDay(day, { weekday: "long", month: "long", day: "numeric" });
const shortDay = (day: string) =>
  formatDay(day, { weekday: "short", month: "short", day: "numeric" });

/** Classes in the order they meet, with lunch and breaks between them. */
function timetable(classes: ScheduledClass[]) {
  const meetings = classes.map((item) => {
    if (!item.rows) {
      const start = periodStart(item, item.period!);
      return { item, name: "", start, time: periodTime(item, item.period!) };
    }
    const row = item.rows.find(
      ({ period, ...rest }) =>
        period === item.period && isForClass({ period, ...rest }, item),
    );
    return {
      item,
      name: "",
      start: row ? toMinutes(row.start) : Infinity,
      time: row ? rowTime(row) : "Time not set",
    };
  });
  const breaks = breaksFor(classes).map((row) => ({
    item: null,
    name: rowName(row),
    start: toMinutes(row.start),
    time: rowTime(row),
  }));
  return [...meetings, ...breaks].sort((a, b) =>
    a.start === b.start ? 0 : a.start - b.start,
  );
}

const rotation = (index: number) => (index % 2 === 0 ? "Odd day" : "Even day");

function Classes({
  meetings,
  index,
  showNames,
}: {
  meetings: Meeting[];
  index: number;
  showNames: boolean;
}) {
  return meetings.map(({ student, allDay, classes }) => {
    const [first] = classes;
    return (
      <div key={`${student} ${allDay}`} className="mt-3">
        {showNames && <h4 className="font-semibold">{student}</h4>}
        {allDay ? (
          <>
            <p className="text-sm">
              <span className="font-medium">All day</span> · {first.detail}
              {first.room && ` · Room ${first.room}`}
              <span className="block text-zinc-600 dark:text-zinc-400">
                {classes.map((item) => item.course_name).join(", ")}
              </span>
            </p>
            {breaksFor(classes).length > 0 && (
              <ul className="mt-2 divide-y divide-zinc-100 text-sm dark:divide-zinc-900">
                {breaksFor(classes).map((row, position) => (
                  <li key={position} className="flex flex-wrap gap-x-4 py-1.5">
                    <span className="w-40 text-zinc-600 dark:text-zinc-400">
                      {rowTime(row)}
                    </span>
                    <span className="min-w-40 flex-1">{rowName(row)}</span>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <>
            {first.bell_schedule === "odd_even" && (
              <p className="mb-1 text-sm font-medium text-blue-600 dark:text-blue-400">
                {rotation(index)}
              </p>
            )}
            <ul className="divide-y divide-zinc-100 text-sm dark:divide-zinc-900">
              {timetable(classes).map(({ item, name, time }, position) => (
                <li key={position} className="flex flex-wrap gap-x-4 py-1.5">
                  <span className="w-40 text-zinc-600 dark:text-zinc-400">
                    {time}
                  </span>
                  {item ? (
                    <span className="min-w-40 flex-1">
                      <span className="font-medium">{item.course_name}</span>
                      <span className="block text-zinc-600 dark:text-zinc-400">
                        Period {item.period} · {item.detail}
                        {item.room &&
                          ` · ${/^\d/.test(item.room) ? "Room " : ""}${item.room}`}
                      </span>
                    </span>
                  ) : (
                    <span className="min-w-40 flex-1">{name}</span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    );
  });
}

/** Whether there's school, for a day with nothing more to say about it. */
function dayStatus(calendar: SchoolCalendar, day: string) {
  if (calendar.schoolDay(day)) return "School day";
  if ([0, 6].includes(weekdayOf(day))) return "Weekend";
  return calendar.events(day).some(({ kind }) => kind === "closed")
    ? "No school"
    : "";
}

function summarize(meetings: Meeting[], index: number, showNames: boolean) {
  return meetings
    .map(({ student, allDay, classes }) => {
      const periods = classes.map((item) => item.period).join(", ");
      const label = classes.length === 1 ? "Period" : "Periods";
      const text = allDay
        ? "All day"
        : classes[0].bell_schedule === "odd_even"
          ? `${rotation(index)}: ${label.toLowerCase()} ${periods}`
          : `${label} ${periods}`;
      return showNames ? `${student}: ${text}` : text;
    })
    .join(" · ");
}

export default function Calendar({ data }: { data: CalendarData }) {
  const { today, classes, rotating } = data;
  const calendar = useMemo(() => createCalendar(data), [data]);
  const [view, setView] = useState<View>("month");
  const [day, setDay] = useState(today);
  const showNames = new Set(classes.map((item) => item.student)).size > 1;

  // The To do list can point to the day something is due.
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const showDay = (event: Event) => {
      setDay((event as CustomEvent<string>).detail);
      setView("month");
      top.current?.scrollIntoView({ block: "center" });
    };
    window.addEventListener(SHOW_DAY, showDay);
    return () => window.removeEventListener(SHOW_DAY, showDay);
  }, []);

  const move = (step: 1 | -1) =>
    setDay(
      view === "month"
        ? addMonths(day, step)
        : addDays(day, step * (view === "week" ? 7 : 1)),
    );

  const weekStart = addDays(day, -weekdayOf(day));
  const week = Array.from({ length: 7 }, (_, index) =>
    addDays(weekStart, index),
  );
  const monthStart = `${day.slice(0, 8)}01`;
  const monthEnd = addDays(addMonths(monthStart, 1), -1);
  const cells: string[] = [];
  for (
    let cell = addDays(monthStart, -weekdayOf(monthStart));
    cell <= monthEnd || cells.length % 7 > 0;
    cell = addDays(cell, 1)
  ) {
    cells.push(cell);
  }

  const year = Number(day.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  // The arrows can go further than the menu, so it always has the year shown.
  const firstYear = Math.min(year, thisYear - YEARS);
  const yearCount = Math.max(year, thisYear + YEARS) - firstYear + 1;

  const title = {
    day: formatDay(day, { month: "long", day: "numeric", year: "numeric" }),
    week: `${formatDay(week[0], { month: "short", day: "numeric" })} – ${formatDay(week[6], { month: "short", day: "numeric", year: "numeric" })}`,
    month: formatDay(day, { month: "long", year: "numeric" }),
  }[view];

  const schoolDay = calendar.schoolDay(day);
  const events = calendar.events(day);
  const details = (
    <section aria-live="polite" className="min-w-0">
      <h3 className="font-semibold">
        {longDay(day)}
        {day === today && (
          <span className="font-normal text-zinc-600 dark:text-zinc-400">
            {" "}
            · Today
          </span>
        )}
      </h3>
      {events.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-2">
          {events.map((event, index) => (
            <li key={index}>
              <EventLabel event={event} />
            </li>
          ))}
        </ul>
      )}
      {(events.length === 0 || schoolDay) && (
        <p className={`mt-1 ${mutedClass}`}>{dayStatus(calendar, day)}</p>
      )}
      {schoolDay && (
        <>
          <Classes
            meetings={classesOn(calendar, classes, day)}
            index={schoolDay.index}
            showNames={showNames}
          />
          {rotating.length > 0 && (
            <ul className="mt-2 text-sm">
              {rotating.map(({ school_name }) => (
                <li key={school_name}>
                  {school_name}: {rotation(schoolDay.index)}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );

  const arrowClass = `${secondaryClass} w-10 px-0`;
  return (
    <>
      <div
        ref={top}
        className="mb-4 flex flex-wrap items-center justify-between gap-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2
            className={
              // The menus already say the month and year.
              view === "month" ? "sr-only" : "mr-2 text-lg font-semibold"
            }
            aria-live="polite"
          >
            {title}
          </h2>
          <select
            aria-label="Month"
            value={Number(day.slice(5, 7)) - 1}
            onChange={(event) =>
              setDay(
                addMonths(
                  day,
                  Number(event.target.value) - (Number(day.slice(5, 7)) - 1),
                ),
              )
            }
            className={`font-semibold ${inputClass}`}
          >
            {months.map((name, index) => (
              <option key={name} value={index}>
                {name}
              </option>
            ))}
          </select>
          <select
            aria-label="Year"
            value={year}
            onChange={(event) =>
              setDay(addMonths(day, (Number(event.target.value) - year) * 12))
            }
            className={`font-semibold ${inputClass}`}
          >
            {Array.from({ length: yearCount }, (_, index) => (
              <option key={index} value={firstYear + index}>
                {firstYear + index}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="Calendar view"
            className="flex rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700"
          >
            {(Object.keys(views) as View[]).map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={view === name}
                onClick={() => setView(name)}
                className={`h-9 cursor-pointer rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                  view === name
                    ? "bg-blue-600 text-white"
                    : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
                }`}
              >
                {views[name]}
              </button>
            ))}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              aria-label={`Previous ${view}`}
              onClick={() => move(-1)}
              className={arrowClass}
            >
              ‹
            </button>
            <button
              type="button"
              onClick={() => setDay(today)}
              className={secondaryClass}
            >
              Today
            </button>
            <button
              type="button"
              aria-label={`Next ${view}`}
              onClick={() => move(1)}
              className={arrowClass}
            >
              ›
            </button>
          </div>
        </div>
      </div>

      {view === "day" && details}

      {view === "week" && (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {week.map((date) => {
            const info = calendar.schoolDay(date);
            const summary = info
              ? summarize(
                  classesOn(calendar, classes, date),
                  info.index,
                  showNames,
                )
              : "";
            const dayEvents = calendar.events(date);
            return (
              <li key={date}>
                <button
                  type="button"
                  onClick={() => {
                    setDay(date);
                    setView("day");
                  }}
                  className={`flex w-full cursor-pointer flex-wrap items-center gap-x-4 gap-y-1 rounded-lg px-2 py-2 text-left hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-900 ${date === today ? "bg-blue-100 dark:bg-blue-950" : ""}`}
                >
                  <span className="w-28 text-sm font-semibold">
                    {shortDay(date)}
                  </span>
                  <span className="flex min-w-40 flex-1 flex-wrap items-center gap-2 text-sm">
                    {dayEvents.map((event, index) => (
                      <EventLabel key={index} event={event} isPlain />
                    ))}
                    {(info || dayEvents.length === 0) && (
                      <span className="text-zinc-600 dark:text-zinc-400">
                        {summary || dayStatus(calendar, date)}
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {view === "month" && (
        <div className="grid items-start gap-6 md:grid-cols-[20rem_1fr]">
          <div>
            <div className="grid grid-cols-7 gap-1 text-center text-sm">
              {week.map((date) => (
                <span
                  key={weekdayOf(date)}
                  aria-hidden="true"
                  className="py-1 text-zinc-600 dark:text-zinc-400"
                >
                  {formatDay(date, { weekday: "short" }).slice(0, 2)}
                </span>
              ))}
              {cells.map((date) => {
                const dayEvents = calendar.events(date);
                // Work still to do matters more than work that's done.
                const event =
                  dayEvents.find((item) => !isDone(item)) ?? dayEvents[0];
                const hasWork = dayEvents.some(
                  (item) => item.kind === "due" && !isDone(item),
                );
                const isOutside = date < monthStart || date > monthEnd;
                const labels = dayEvents
                  .map((item) =>
                    isDone(item) ? `${item.label} (done)` : item.label,
                  )
                  .join(", ");
                const color = event
                  ? isDone(event)
                    ? doneColor
                    : eventColors[event.kind]
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-900";
                return (
                  <button
                    key={date}
                    type="button"
                    title={labels || undefined}
                    aria-label={`${longDay(date)}${labels && `, ${labels}`}`}
                    aria-pressed={date === day}
                    aria-current={date === today ? "date" : undefined}
                    onClick={() => setDay(date)}
                    className={`relative flex h-10 cursor-pointer items-center justify-center rounded-lg focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-600 ${
                      date === day
                        ? "bg-blue-600 font-semibold text-white"
                        : color
                    } ${isOutside ? "opacity-50" : ""} ${date === today ? "font-bold ring-2 ring-blue-600 dark:ring-blue-400" : ""}`}
                  >
                    {Number(date.slice(8))}
                    {event && (
                      <span
                        aria-hidden="true"
                        className="absolute right-0.5 bottom-0 text-[0.5rem] leading-3"
                      >
                        {isDone(event) ? "✓" : icons[event.kind]}
                        {hasWork && event.kind !== "due" && icons.due}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          <div className="min-w-0">
            {details}
            <MonthEvents
              runs={listEvents(calendar, monthStart, monthEnd)}
              month={formatDay(day, { month: "long" })}
            />
          </div>
        </div>
      )}

      <Announcements
        calendar={calendar}
        work={data.work}
        today={today}
        saved={data.notice}
      />
    </>
  );
}

function MonthEvents({
  runs,
  month,
}: {
  runs: ReturnType<typeof listEvents>;
  month: string;
}) {
  const short = (day: string) =>
    formatDay(day, { month: "short", day: "numeric" });
  const list = (items: typeof runs) => (
    <ul className="flex flex-wrap gap-2">
      {items.map((run, index) => (
        <li key={index}>
          <EventLabel
            event={run}
            dates={
              run.from === run.to
                ? short(run.from)
                : `${short(run.from)} – ${short(run.to)}`
            }
          />
        </li>
      ))}
    </ul>
  );
  const due = runs.filter(({ kind }) => kind === "due");
  // Teachers' own assignments don't have a state.
  const todo = due.filter(({ state }) => state === "todo" || state === "late");
  const rest = due.filter((run) => !todo.includes(run));
  const others = runs.filter(({ kind }) => kind !== "due");
  return (
    <>
      {others.length > 0 && (
        <section className="mt-5">
          <h3 className="mb-2 font-semibold">In {month}</h3>
          {list(others)}
        </section>
      )}
      {todo.length > 0 && (
        <section className="mt-5">
          <h3 className="mb-2 font-semibold">
            To do in {month} ({todo.length})
          </h3>
          {list(todo)}
        </section>
      )}
      {rest.length > 0 && (
        <details className="mt-5">
          <summary className="cursor-pointer rounded font-semibold focus-visible:outline-2 focus-visible:outline-blue-600">
            {rest.some(isDone) ? "Done" : "Due"} in {month} ({rest.length})
          </summary>
          <div className="mt-2">{list(rest)}</div>
        </details>
      )}
    </>
  );
}
