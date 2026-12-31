"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { daysBetween, formatDay, formatTime } from "../calendar/days";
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

const buttonClass =
  "h-10 cursor-pointer rounded-lg bg-white px-4 text-sm font-medium text-zinc-900 hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white disabled:cursor-default disabled:opacity-60";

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
    <ul className="mt-6 grid gap-2 border-t border-white/25 pt-5 sm:grid-cols-2 lg:grid-cols-3">
      {tracks.map((track) => {
        const status = statusAt(track, data, moment.day, moment.seconds);
        const count = countdown(status, moment);
        return (
          <li key={track.id}>
            <button
              type="button"
              aria-pressed={track.id === current.id}
              onClick={() => onPick(track.id)}
              className="h-full w-full cursor-pointer rounded-lg border border-white/25 px-3 py-2 text-left text-sm hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-white aria-pressed:border-white aria-pressed:bg-white/15"
            >
              <span className="block text-white/85">{trackName(track)}</span>
              <span className="flex flex-wrap justify-between gap-x-3">
                <span className="font-semibold">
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
export default function BellClock({ data }: { data: ClockData }) {
  const { tracks, schoolDays } = data;
  const now = useNow();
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
  const boxClass =
    "mt-6 rounded-xl bg-blue-700 p-5 text-white sm:p-6 dark:bg-blue-900";
  // The server can't know the time in the browser, so it leaves the space.
  if (!moment) {
    return (
      <section aria-label="School clock" className={`min-h-64 ${boxClass}`}>
        Loading clock…
      </section>
    );
  }

  const status = statusAt(current, data, moment.day, moment.seconds);
  const count = countdown(status, moment);
  const isSet = hasTimes(current);
  const time = formatTime(Math.floor(moment.seconds / 60));
  const isAtEnd = isDemo && demo >= to;
  const nextBell = isDemo ? bells.find((minutes) => minutes > demo) : undefined;

  return (
    <section aria-label="School clock" className={boxClass}>
      <div className="flex flex-col items-center gap-6 sm:flex-row sm:gap-8">
        <div className="w-44 shrink-0 sm:w-52">
          <ClockFace seconds={moment.seconds} label={`It's ${time}`} />
        </div>
        <div className="w-full min-w-0 flex-1">
          <p className="font-semibold">
            {time}
            {isDemo &&
              `, demo of ${formatDay(moment.day, { weekday: "long", month: "long", day: "numeric" })}`}
          </p>
          {tracks.length > 1 && (
            <p className="text-white/85">{trackName(current)}</p>
          )}
          <p className="text-4xl font-bold break-words sm:text-5xl">
            {isSet ? status.title : "No times yet"}
          </p>
          <p className="mt-1 text-lg">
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
              aria-valuenow={Math.round(
                ((moment.seconds - status.now.start) /
                  (status.now.end - status.now.start)) *
                  100,
              )}
              className="mt-3 h-3 overflow-hidden rounded-full bg-white/25"
            >
              <div
                className="h-full bg-[#ffcf33]"
                style={{
                  width: `${((moment.seconds - status.now.start) / (status.now.end - status.now.start)) * 100}%`,
                }}
              />
            </div>
          )}
          {isSet && count && (
            <p className="mt-2 text-2xl font-semibold tabular-nums">
              {formatCountdown(count.left)}{" "}
              <span className="text-base font-normal">{count.words}</span>
            </p>
          )}
          {isSet && (
            <p className="mt-1 text-white/90">{describeNext(status, moment)}</p>
          )}
        </div>
      </div>

      {tracks.length > 1 && (
        <Others
          tracks={tracks}
          current={current}
          data={data}
          moment={moment}
          onPick={setPicked}
        />
      )}

      {demoDay && (
        <div className="mt-5 flex flex-wrap items-center gap-3">
          {!isDemo ? (
            <button
              type="button"
              onClick={() => setDemo(bells[0])}
              className={buttonClass}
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
                className="w-full accent-[#ffcf33]"
              />
              <button
                type="button"
                onClick={() => {
                  if (isAtEnd) setDemo(from);
                  setIsPlaying(isAtEnd || !isPlaying);
                }}
                className={buttonClass}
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
                className={buttonClass}
              >
                Skip to next bell
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsPlaying(false);
                  setDemo(null);
                }}
                className={buttonClass}
              >
                Use real time
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
