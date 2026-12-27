"use client";

import { type KeyboardEvent, type PointerEvent, useCallback, useState } from "react";
import type { ChartType } from "./chart-options";

export type Point = {
  key: string;
  label: string;
  title: string;
  value: number;
  detail: string;
  /** Starts a new line, so summer breaks aren't drawn as if they had data. */
  startsLine: boolean;
};

type PlotProps = {
  points: Point[];
  type: ChartType;
  ticks: number[];
  format: (value: number) => string;
  /** Describes the whole chart to screen readers. */
  summary: string;
};

const focusClass =
  "rounded outline-none focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600";
const gridClass = "stroke-zinc-200 dark:stroke-zinc-800";

/** Arrow keys step through the points; Escape hides the details. */
function useActive(count: number) {
  const [index, setActive] = useState<number | null>(null);
  const active = index !== null && index < count ? index : null;
  const onKeyDown = (event: KeyboardEvent) => {
    const next = {
      ArrowRight: (active ?? -1) + 1,
      ArrowDown: (active ?? -1) + 1,
      ArrowLeft: (active ?? count) - 1,
      ArrowUp: (active ?? count) - 1,
      Home: 0,
      End: count - 1,
    }[event.key];
    if (event.key === "Escape") setActive(null);
    if (next === undefined) return;
    event.preventDefault();
    setActive(Math.min(Math.max(next, 0), count - 1));
  };
  return { active, setActive, onKeyDown };
}

function Tooltip({
  point,
  format,
  style,
}: {
  point: Point;
  format: PlotProps["format"];
  style: React.CSSProperties;
}) {
  return (
    <div
      role="status"
      style={style}
      className="pointer-events-none absolute z-10 w-max max-w-56 rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs shadow-md dark:border-zinc-700 dark:bg-zinc-900"
    >
      <p className="text-base font-semibold">{format(point.value)}</p>
      <p>{point.title}</p>
      <p className="text-zinc-600 dark:text-zinc-400">{point.detail}</p>
    </div>
  );
}

const shorten = (text: string, length: number) =>
  text.length > length ? `${text.slice(0, length - 1).trimEnd()}…` : text;

/** Lines, areas, columns and dots, with groups running left to right. */
export function VerticalPlot({ points, type, ticks, format, summary }: PlotProps) {
  const [available, setAvailable] = useState(720);
  const measure = useCallback((element: HTMLDivElement) => {
    const observer = new ResizeObserver(([entry]) =>
      setAvailable(Math.floor(entry.contentRect.width)),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const { active, setActive, onKeyDown } = useActive(points.length);

  const left = 52;
  const right = 16;
  const top = 12;
  const plotHeight = 260;
  const longest = Math.max(...points.map((point) => point.label.length));
  // Named groups (schools, teachers) need every label, so slant long ones.
  const isNamed = type === "columns" && !points.some((point) => point.startsLine);
  const roomy = (available - left - right) / points.length;
  const isSlanted = isNamed && longest * 6.5 + 8 > roomy;
  const minBand = isSlanted ? 26 : type === "columns" ? 5 : 0;
  const width = Math.max(available, left + right + minBand * points.length);
  const band = (width - left - right) / points.length;
  const bottom = isSlanted ? 104 : 30;
  const height = top + plotHeight + bottom;

  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const x = (index: number) => left + band * (index + 0.5);
  const y = (value: number) =>
    top + plotHeight * (1 - (value - low) / (high - low));
  const base = y(low);

  const lines: number[][] = [];
  points.forEach((point, index) => {
    if (index === 0 || point.startsLine) lines.push([]);
    lines[lines.length - 1].push(index);
  });
  const path = (indexes: number[]) =>
    indexes
      .map((i, n) => `${n ? "L" : "M"}${x(i).toFixed(1)} ${y(points[i].value).toFixed(1)}`)
      .join("");

  const labelEvery = isNamed
    ? 1
    : Math.max(1, Math.ceil((longest * 6.5 + 16) / band));
  const isJoined = type === "line" || type === "area";
  const showMarkers = !isJoined || band >= 14;
  const barWidth = Math.max(1, Math.min(band - 2, 44));

  const onPointer = (event: PointerEvent<SVGSVGElement>) => {
    const { left: start } = event.currentTarget.getBoundingClientRect();
    const index = Math.floor((event.clientX - start - left) / band);
    setActive(Math.min(Math.max(index, 0), points.length - 1));
  };
  const current = active === null ? null : points[active];
  const currentY = current ? y(current.value) : 0;

  return (
    <div ref={measure} className="overflow-x-auto">
      <div
        role="group"
        tabIndex={0}
        aria-label={summary}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        className={`relative ${focusClass}`}
        style={{ width }}
      >
        <svg
          aria-hidden
          width={width}
          height={height}
          className="block touch-pan-x touch-pan-y"
          onPointerMove={onPointer}
          onPointerDown={onPointer}
          onPointerLeave={() => setActive(null)}
        >
          {ticks.map((tick) => (
            <g key={tick}>
              <line
                x1={left}
                x2={width - right}
                y1={y(tick)}
                y2={y(tick)}
                className={gridClass}
              />
              <text
                x={left - 8}
                y={y(tick)}
                dy="0.32em"
                textAnchor="end"
                className="fill-zinc-600 text-xs tabular-nums dark:fill-zinc-400"
              >
                {format(tick)}
              </text>
            </g>
          ))}
          {points.map((point, index) =>
            index % labelEvery ? null : (
              <text
                key={point.key}
                x={x(index)}
                y={base + (isSlanted ? 14 : 20)}
                textAnchor={isSlanted ? "end" : "middle"}
                transform={
                  isSlanted ? `rotate(-40 ${x(index)} ${base + 14})` : undefined
                }
                className="fill-zinc-600 text-xs dark:fill-zinc-400"
              >
                {shorten(point.label, isSlanted ? 18 : 40)}
              </text>
            ),
          )}

          {active !== null && type !== "columns" && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={top}
              y2={base}
              className="stroke-zinc-400 dark:stroke-zinc-600"
            />
          )}
          {type === "area" &&
            lines.map((line) => (
              <path
                key={line[0]}
                d={`${path(line)}L${x(line[line.length - 1])} ${base}L${x(line[0])} ${base}Z`}
                fill="var(--series)"
                fillOpacity={0.15}
              />
            ))}
          {isJoined &&
            lines.map((line) => (
              <path
                key={line[0]}
                d={path(line)}
                fill="none"
                stroke="var(--series)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
          {type === "columns"
            ? points.map((point, index) => {
                const barHeight = base - y(point.value);
                const r = Math.min(4, barWidth / 2, barHeight);
                return (
                  <path
                    key={point.key}
                    d={`M${x(index) - barWidth / 2} ${base}v${r - barHeight}q0 ${-r} ${r} ${-r}h${barWidth - 2 * r}q${r} 0 ${r} ${r}v${barHeight - r}z`}
                    fill="var(--series)"
                    opacity={active === null || active === index ? 1 : 0.5}
                  />
                );
              })
            : points.map((point, index) =>
                showMarkers || index === active ? (
                  <circle
                    key={point.key}
                    cx={x(index)}
                    cy={y(point.value)}
                    r={index === active ? 6 : points.length > 80 ? 3 : 4}
                    fill="var(--series)"
                    strokeWidth={points.length > 80 ? 1 : 2}
                    className="stroke-white dark:stroke-zinc-950"
                  />
                ) : null,
              )}
        </svg>
        {current && active !== null && (
          <Tooltip
            point={current}
            format={format}
            style={{
              left: Math.min(Math.max(x(active), 116), width - 116),
              ...(currentY > 110
                ? { top: currentY - 12, transform: "translate(-50%, -100%)" }
                : { top: currentY + 14, transform: "translateX(-50%)" }),
            }}
          />
        )}
      </div>
    </div>
  );
}

const rowClass =
  "grid grid-cols-[7rem_minmax(0,1fr)_3.75rem] gap-x-3 sm:grid-cols-[12rem_minmax(0,1fr)_3.75rem]";

/** Bars and dots with one group per row, which leaves room for long names. */
export function HorizontalPlot({ points, type, ticks, format, summary }: PlotProps) {
  const { active, setActive, onKeyDown } = useActive(points.length);
  const low = ticks[0];
  const high = ticks[ticks.length - 1];
  const across = (value: number) => `${((value - low) / (high - low)) * 100}%`;

  return (
    <div
      role="group"
      tabIndex={0}
      aria-label={summary}
      onKeyDown={onKeyDown}
      onBlur={() => setActive(null)}
      onPointerLeave={() => setActive(null)}
      className={`relative text-sm ${focusClass}`}
    >
      <div aria-hidden className={`absolute inset-0 bottom-6 ${rowClass}`}>
        <div className="relative col-start-2">
          {ticks.map((tick) => (
            <div
              key={tick}
              className="absolute inset-y-0 w-px bg-zinc-200 dark:bg-zinc-800"
              style={{ left: across(tick) }}
            />
          ))}
        </div>
      </div>
      {points.map((point, index) => (
        <div
          key={point.key}
          onPointerEnter={() => setActive(index)}
          onPointerDown={() => setActive(index)}
          className={`relative h-7 items-center ${rowClass}`}
        >
          <span aria-hidden className="truncate text-right">
            {point.label}
          </span>
          <span aria-hidden className="relative h-full">
            {type === "bars" ? (
              <span
                className="absolute inset-y-1.5 left-0 rounded-r bg-(--series)"
                style={{
                  width: across(point.value),
                  opacity: active === null || active === index ? 1 : 0.5,
                }}
              />
            ) : (
              <span
                className={`absolute top-1/2 -translate-1/2 rounded-full bg-(--series) ring-2 ring-white dark:ring-zinc-950 ${active === index ? "size-4" : "size-2.5"}`}
                style={{ left: across(point.value) }}
              />
            )}
          </span>
          <span aria-hidden className="text-right tabular-nums">
            {format(point.value)}
          </span>
          {active === index && (
            <Tooltip
              point={point}
              format={format}
              style={{
                left: "50%",
                transform: "translateX(-50%)",
                ...(index > 3 ? { bottom: "100%" } : { top: "100%" }),
              }}
            />
          )}
        </div>
      ))}
      <div
        aria-hidden
        className={`h-6 items-end text-xs text-zinc-600 dark:text-zinc-400 ${rowClass}`}
      >
        <div className="relative col-start-2 h-4">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2 tabular-nums"
              style={{ left: across(tick) }}
            >
              {format(tick)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
