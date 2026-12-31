"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { type ClockLook, clockLooks } from "../../lib/look";
import { daysBetween, formatDay, formatTime } from "../calendar/days";
import { mutedClass, secondaryClass } from "../grades/styles";
import { saveClock } from "../settings/actions";
import ClockFace from "./clock-face";
import {
  bellsOn,
  type ClockData,
  formatCountdown,
  hasTimes,
  type Status,
  statusAt,
  type Track,
} from "./status";

const schoolTime = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles",
  hourCycle: "h23",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** A moment as the date and time at school, wherever the person is. */
function toSchoolTime(second: number) {
  const parts = Object.fromEntries(
    schoolTime
      .formatToParts(second * 1000)
      .map(({ type, value }) => [type, value]),
  );
  return {
    day: `${parts.year}-${parts.month}-${parts.day}`,
    seconds:
      Number(parts.hour) * 3600 +
      Number(parts.minute) * 60 +
      Number(parts.second),
  };
}

function subscribe(onTick: () => void) {
  const timer = setInterval(onTick, 250);
  return () => clearInterval(timer);
}
/** The time in whole seconds, or null until the page is in the browser. */
const useNow = () =>
  useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 1000),
    () => null,
  );

type Moment = { day: string; seconds: number };

/** What the countdown counts to, and how it's worded. */
function countdown({ now, next }: Status, { day, seconds }: Moment) {
  if (now) return { left: now.end - seconds, words: "left" };
  if (!next) return null;
  const left = daysBetween(day, next.day) * 86400 + next.start - seconds;
  return left < 86400 ? { left, words: "to go" } : null;
}

function describeNext({ next }: Status, { day }: Moment) {
  if (!next) return "";
  const time = formatTime(next.start / 60);
  if (next.day === day) return `Next: ${next.name} at ${time}`;
  const date = formatDay(next.day, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
  return `Next: ${next.name} on ${date} at ${time}`;
}

const trackName = ({ name, detail }: Track) =>
  [name, detail].filter(Boolean).join(" · ");

/** The other timetables, each with its own countdown. Picks the main one. */
function Others({
  tracks,
  current,
  data,
  moment,
  onPick,
}: {
  tracks: Track[];
  current: Track;
  data: ClockData;
  moment: Moment;
  onPick: (id: string) => void;
}) {
  return (
    <ul className="mt-5 grid gap-1 border-t border-zinc-200 pt-4 @lg:grid-cols-2 dark:border-zinc-800">
      {tracks.map((track) => {
        const status = statusAt(track, data, moment.day, moment.seconds);
        const count = countdown(status, moment);
        return (
          <li key={track.id}>
            <button
              type="button"
              aria-pressed={track.id === current.id}
              onClick={() => onPick(track.id)}
              className="h-full w-full cursor-pointer rounded-lg px-3 py-2 text-left text-sm hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 aria-pressed:bg-blue-600 aria-pressed:text-white dark:hover:bg-zinc-900 dark:aria-pressed:bg-blue-600"
            >
              <span className="block text-xs opacity-80">
                {trackName(track)}
              </span>
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="font-medium">
                  {hasTimes(track) ? status.title : "No times yet"}
                </span>
                {hasTimes(track) && count && (
                  <span className="tabular-nums">
                    {formatCountdown(count.left)} {count.words}
                  </span>
                )}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** A clock with what's on now, a countdown to the next bell, and a demo. */
export default function BellClock({
  data,
  savedLook,
}: {
  data: ClockData;
  savedLook: ClockLook;
}) {
  const { tracks, schoolDays } = data;
  const now = useNow();
  const [look, setLook] = useState(savedLook);
  const [picked, setPicked] = useState<string | null>(null);
  /** Minutes from midnight in the demo, or null to show the real time. */
  const [demo, setDemo] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const real = now === null ? null : toSchoolTime(now);
  // Whoever has something on comes first, until the person picks one.
  const current =
    tracks.find(({ id }) => id === picked) ??
    (real &&
      tracks.find(
        (track) => statusAt(track, data, real.day, real.seconds).now,
      )) ??
    tracks.find(hasTimes) ??
    tracks[0];

  // The demo is of the next day that has anything on.
  const demoDay = schoolDays.find(
    ({ day }) =>
      (!real || day >= real.day) && bellsOn(current, data, day).length > 0,
  )?.day;
  const bells = demoDay ? bellsOn(current, data, demoDay) : [];
  const from = (bells[0] ?? 0) - 15;
  const to = (bells.at(-1) ?? 0) + 15;

  useEffect(() => {
    if (!isPlaying) return;
    const timer = setInterval(
      () => setDemo((minutes) => Math.min((minutes ?? from) + 1, to)),
      120,
    );
    return () => clearInterval(timer);
  }, [isPlaying, from, to]);

  const isDemo = demo !== null && !!demoDay;
  const moment = isDemo
    ? { day: demoDay, seconds: Math.min(Math.max(demo, from), to) * 60 }
    : real;
  // The server can't know the time in the browser, so it leaves the space.
  if (!moment) return <p className="lg:min-h-96">Loading clock…</p>;

  const status = statusAt(current, data, moment.day, moment.seconds);
  const count = countdown(status, moment);
  const isSet = hasTimes(current);
  const time = formatTime(Math.floor(moment.seconds / 60));
  const passed = status.now
    ? ((moment.seconds - status.now.start) /
        (status.now.end - status.now.start)) *
      100
    : 0;
  const isAtEnd = isDemo && demo >= to;
  const nextBell = isDemo ? bells.find((minutes) => minutes > demo) : undefined;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">Clock</h2>
        <div
          role="group"
          aria-label="Clock style"
          className="flex rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700"
        >
          {(Object.keys(clockLooks) as ClockLook[]).map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={look === name}
              onClick={() => {
                setLook(name);
                saveClock(name).catch(() => {});
              }}
              className={`h-7 cursor-pointer rounded-md px-2 text-xs font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                look === name
                  ? "bg-blue-600 text-white"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              {clockLooks[name]}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-col gap-4 @lg:flex-row @lg:items-center @lg:gap-8">
        {look === "face" && (
          <div className="mx-auto w-44 shrink-0 @lg:mx-0">
            <ClockFace seconds={moment.seconds} label={`It's ${time}`} />
          </div>
        )}
        <div className="min-w-0 flex-1">
          {look === "face" ? (
            <p className="text-sm font-medium tabular-nums">{time}</p>
          ) : (
            <p className="text-4xl font-semibold tracking-tight whitespace-nowrap tabular-nums">
              {time}
            </p>
          )}
          {isDemo && (
            <p className={mutedClass}>
              Demo of{" "}
              {formatDay(moment.day, {
                weekday: "long",
                month: "long",
                day: "numeric",
              })}
            </p>
          )}
          {tracks.length > 1 && (
            <p className={`mt-2 ${mutedClass}`}>{trackName(current)}</p>
          )}
          <p className="mt-1 text-2xl font-semibold break-words">
            {isSet ? status.title : "No times yet"}
          </p>
          <p className={mutedClass}>
            {isSet
              ? status.detail
              : "The school hasn't entered this schedule's times."}
          </p>
          {isSet && status.now && count && (
            <div
              role="progressbar"
              aria-label="How much of this has passed"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(passed)}
              className="mt-3 h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
            >
              <div
                className="h-full bg-blue-600"
                style={{ width: `${passed}%` }}
              />
            </div>
          )}
          {isSet && count && (
            <p className="mt-2 text-xl font-semibold tabular-nums">
              {formatCountdown(count.left)}{" "}
              <span className="text-sm font-normal">{count.words}</span>
            </p>
          )}
          {isSet && (
            <p className={`mt-1 ${mutedClass}`}>
              {describeNext(status, moment)}
            </p>
          )}
        </div>
      </div>

      {demoDay && (
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isDemo ? (
            <button
              type="button"
              onClick={() => setDemo(bells[0])}
              className={secondaryClass}
            >
              Try a demo day
            </button>
          ) : (
            <>
              <input
                type="range"
                min={from}
                max={to}
                value={demo}
                aria-label="Demo time"
                aria-valuetext={time}
                onChange={(event) => {
                  setIsPlaying(false);
                  setDemo(Number(event.target.value));
                }}
                className="w-full accent-blue-600"
              />
              <button
                type="button"
                onClick={() => {
                  if (isAtEnd) setDemo(from);
                  setIsPlaying(isAtEnd || !isPlaying);
                }}
                className={secondaryClass}
              >
                {isPlaying && !isAtEnd ? "Pause" : "Play the day"}
              </button>
              <button
                type="button"
                disabled={nextBell === undefined}
                onClick={() => {
                  setIsPlaying(false);
                  if (nextBell !== undefined) setDemo(nextBell);
                }}
                className={secondaryClass}
              >
                Skip to next bell
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setDemo(null);
                }}
                className={secondaryClass}
              >
                Use real time
              </button>
            </>
          )}
        </div>
      )}

      {tracks.length > 1 && (
        <Others
          tracks={tracks}
          current={current}
          data={data}
          moment={moment}
          onPick={setPicked}
        />
      )}
    </>
  );
}
