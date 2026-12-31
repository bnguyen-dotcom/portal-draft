"use client";

import {
  type KeyboardEvent,
  type PointerEvent,
  useCallback,
  useState,
} from "react";
import type { ChartKind } from "./catalog";
import { type ReportId, reportOf } from "./catalog";
import { useGuide } from "./guide";
import type { Options } from "./options";
import type { Result } from "./result";
import { draw, formatValue, type Ink, type Spot } from "./shapes";

// The series colors stay apart for color blindness, on light and dark pages.
const colorClass =
  "[--s0:#257de0] [--s1:#f47230] [--s2:#00b894] [--s3:#f2a600] [--s4:#ee7fac] [--s5:#008a17] [--s6:#6a4ce2] [--s7:#ec4647] dark:[--s0:#338ced] dark:[--s1:#e76624] dark:[--s2:#00a888] dark:[--s3:#d28e05] dark:[--s4:#e24d8b] dark:[--s5:#0aac23] dark:[--s6:#9887ef] dark:[--s7:#eb6263]" +
  " [--q0:#cce3fd] [--q1:#b6d5f8] [--q2:#9dc8f7] [--q3:#84b9f3] [--q4:#6aabf1] [--q5:#338ced] [--q6:#2370cd] [--q7:#1757ac] [--q8:#0e3d7e] dark:[--q0:#0e3d7e] dark:[--q1:#0f4a96] dark:[--q2:#1757ac] dark:[--q3:#1b64be] dark:[--q4:#2370cd] dark:[--q5:#338ced] dark:[--q6:#6aabf1] dark:[--q7:#9dc8f7] dark:[--q8:#cce3fd]" +
  " [--d0:#dc3c3d] [--d1:#f3aaa8] [--d2:#84b9f3] [--d3:#1b64be] dark:[--d0:#eb6263] dark:[--d1:#8f4443] dark:[--d2:#1757ac] dark:[--d3:#519ced]" +
  " [--on-light:#191919] [--on-dark:#ffffff] [--low:#191919] [--high:#ffffff] dark:[--low:#ffffff] dark:[--high:#191919]" +
  " [--grid:#e7e7e7] [--muted:#666666] [--blank:#f4f4f5] [--forecast:#a1a1aa] dark:[--grid:#303030] dark:[--muted:#9c9c9c] dark:[--blank:#27272a] dark:[--forecast:#71717a]";

/** Turns an ink from shapes.ts into a color for the page. */
function css(ink: Ink) {
  if (ink === "none") return "transparent";
  if (ink === "text") return "currentColor";
  if (ink === "white") return "var(--on-dark)";
  if (ink === "black") return "var(--on-light)";
  // Text on the colors that run from light to dark.
  if (ink.startsWith("dt")) {
    return ink === "dt0" || ink === "dt3" ? "var(--high)" : "var(--low)";
  }
  if (/^t\d$/.test(ink))
    return Number(ink[1]) < 5 ? "var(--low)" : "var(--high)";
  return `var(--${ink})`;
}

/** A report's chart. `onPick` runs when someone clicks a part of it. */
export default function Chart({
  id,
  options,
  result,
  onPick,
}: {
  id: ReportId;
  options: Options;
  result: Result;
  onPick?: (spot: Spot) => void;
}) {
  const [width, setWidth] = useState(640);
  const [active, setActive] = useState<Spot | null>(null);
  // Where the mouse is on a line chart, for the line that follows it.
  const [mouse, setMouse] = useState<number | null>(null);
  const hasGuide = useGuide();
  const measureWidth = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(Math.max(280, Math.floor(entry.contentRect.width))),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const { title, measure, unit } = reportOf(id);
  const { shapes, height, at, legend, plot } = draw({
    kind: options.kind as ChartKind,
    measure,
    result,
    width,
    color: Number(options.color),
    hasLabels: options.labels !== "no",
    isLevels: id === "caaspp" || id === "elpac",
  });
  const cellAt = ([s, c]: Spot) => result.cells[s][c];
  const canPick = (spot: Spot) =>
    onPick &&
    (cellAt(spot).value ?? 0) > 0 &&
    !(result.forecast && spot[1] === result.cats.length - 1);
  const nameOf = ([s, c]: Spot) =>
    [result.cats[c].label, result.series.length > 1 && result.series[s].label]
      .filter(Boolean)
      .join(", ");

  function follow(event: PointerEvent<SVGSVGElement>) {
    if (!plot || !hasGuide) return;
    const box = event.currentTarget.getBoundingClientRect();
    const x = ((event.clientX - box.left) / box.width) * width;
    setMouse(x >= plot.left && x <= plot.right ? x : null);
  }
  // The points closest to the line, one on each of the chart's lines.
  const line = plot && hasGuide ? mouse : null;
  let nearest: { c: number; x: number } | null = null;
  if (line !== null) {
    for (const c of result.cats.keys()) {
      const point = result.series
        .map((_, s) => at.get(`${s},${c}`))
        .find((item) => item !== undefined);
      if (
        point &&
        (!nearest || Math.abs(point.x - line) < Math.abs(nearest.x - line))
      ) {
        nearest = { c, x: point.x };
      }
    }
  }

  const place = active && at.get(active.join());
  const cell = active && cellAt(active);
  return (
    <div className={colorClass}>
      {legend.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
          {legend.map(({ label, ink }) => (
            <li key={label} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="size-3 rounded-sm"
                style={{ background: css(ink) }}
              />
              {label}
            </li>
          ))}
        </ul>
      )}
      <div ref={measureWidth} className="relative overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          width={width}
          height={height}
          role={onPick ? "group" : "img"}
          aria-label={`${title}. The table has the same numbers.`}
          onPointerMove={follow}
          onPointerLeave={() => {
            setActive(null);
            setMouse(null);
          }}
          className="block max-w-full"
        >
          {shapes.map((shape, index) => {
            const { spot } = shape;
            const isButton = spot && canPick(spot);
            const events = spot && {
              onPointerEnter: () => setActive(spot),
              ...(isButton && {
                role: "button",
                tabIndex: 0,
                "aria-label": `${nameOf(spot)}: ${formatValue(cellAt(spot).value, measure)}. See the students`,
                onClick: () => onPick!(spot),
                onFocus: () => setActive(spot),
                onBlur: () => setActive(null),
                onKeyDown: (event: KeyboardEvent) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onPick!(spot);
                },
                className:
                  "cursor-pointer outline-none focus-visible:stroke-blue-600 focus-visible:stroke-2",
              }),
            };
            switch (shape.type) {
              case "rect":
                return (
                  <rect
                    key={index}
                    x={shape.x}
                    y={shape.y}
                    width={shape.w}
                    height={shape.h}
                    rx={Math.min(shape.round ?? 0, shape.w / 2, shape.h / 2)}
                    fill={css(shape.fill)}
                    {...events}
                  />
                );
              case "line":
                return (
                  <line
                    key={index}
                    x1={shape.x1}
                    y1={shape.y1}
                    x2={shape.x2}
                    y2={shape.y2}
                    stroke={css(shape.stroke)}
                    strokeWidth={shape.width}
                  />
                );
              case "path":
                return (
                  <path
                    key={index}
                    d={shape.d}
                    fill={shape.fill ? css(shape.fill) : "none"}
                    opacity={shape.opacity}
                    stroke={shape.stroke && css(shape.stroke)}
                    strokeWidth={shape.width}
                    strokeLinejoin="round"
                    strokeDasharray={shape.isDashed ? "5 5" : undefined}
                    {...events}
                  />
                );
              case "circle":
                return (
                  <circle
                    key={index}
                    cx={shape.x}
                    cy={shape.y}
                    r={shape.r}
                    fill={css(shape.fill)}
                    {...events}
                  />
                );
              case "text":
                return (
                  <text
                    key={index}
                    x={shape.x}
                    y={shape.y}
                    fontSize={shape.size ?? 12}
                    fontWeight={shape.isBold ? 600 : undefined}
                    textAnchor={shape.anchor}
                    fill={css(shape.ink)}
                    className="pointer-events-none"
                  >
                    {shape.text}
                  </text>
                );
            }
          })}
          {plot && line !== null && nearest && (
            <g className="pointer-events-none" data-guide>
              <line
                x1={line}
                x2={line}
                y1={plot.top}
                y2={plot.bottom}
                stroke="var(--muted)"
                strokeWidth={1}
              />
              {result.series.map(({ key }, s) => {
                const point = at.get(`${s},${nearest.c}`);
                return (
                  point && (
                    <circle
                      key={key}
                      cx={point.x}
                      cy={point.y}
                      r={7}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                    />
                  )
                );
              })}
            </g>
          )}
        </svg>
        {line !== null && nearest && (
          <div
            className="pointer-events-none absolute top-0 z-10 w-max max-w-64 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900"
            style={
              line > width / 2
                ? { right: width - line + 12 }
                : { left: line + 12 }
            }
          >
            <p className="mb-1 font-medium">{result.cats[nearest.c].label}</p>
            <ul>
              {result.series.map(({ key, label }, s) => {
                const { value, isHidden } = cellAt([s, nearest.c]);
                return (
                  <li key={key} className="flex items-center gap-1.5">
                    {legend[s] && (
                      <span
                        aria-hidden="true"
                        className="size-2.5 shrink-0 rounded-sm"
                        style={{ background: css(legend[s].ink) }}
                      />
                    )}
                    <span className="font-semibold">
                      {isHidden ? "Hidden" : formatValue(value, measure)}
                    </span>
                    <span className="truncate">
                      {result.series.length > 1 ? label : unit}
                    </span>
                  </li>
                );
              })}
            </ul>
            {active && canPick(active) && (
              <p className="mt-1 font-medium">Click to see the students</p>
            )}
          </div>
        )}
        {line === null && active && place && cell && (
          <div
            role="status"
            className="pointer-events-none absolute z-10 w-max max-w-56 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900"
            style={{
              ...(place.x > width / 2
                ? { right: width - place.x + 12 }
                : { left: place.x + 12 }),
              top: Math.max(0, Math.min(place.y - 20, height - 76)),
            }}
          >
            {cell.isHidden ? (
              <p>Hidden: 10 or fewer students</p>
            ) : (
              <p className="text-sm font-semibold">
                {formatValue(cell.value, measure)}{" "}
                <span className="text-xs font-normal">{unit}</span>
              </p>
            )}
            <p>{nameOf(active)}</p>
            {cell.den !== null && measure !== "average" && (
              <p className="text-zinc-600 dark:text-zinc-400">
                {Math.round(cell.num).toLocaleString("en-US")} of{" "}
                {Math.round(cell.den).toLocaleString("en-US")}
              </p>
            )}
            {canPick(active) && (
              <p className="mt-1 font-medium">Click to see the students</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
