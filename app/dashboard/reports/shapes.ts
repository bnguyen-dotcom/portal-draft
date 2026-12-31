import type { ChartKind, Measure } from "./catalog";
import type { Result } from "./result";

/**
 * What something is drawn in. The screen and the PDF each have their own
 * colors for these: s0 to s7 for series, q0 to q8 from least to most, d0 to d3
 * from worst to best, and t0 to t8 for text on top of q0 to q8.
 */
export type Ink = string;

/** The series and the bar something belongs to. */
export type Spot = [series: number, cat: number];

export type Shape = { spot?: Spot } & (
  | {
      type: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      fill: Ink;
      round?: number;
    }
  | {
      type: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: Ink;
      width: number;
      isDashed?: boolean;
    }
  | {
      type: "path";
      d: string;
      fill?: Ink;
      stroke?: Ink;
      width?: number;
      isDashed?: boolean;
      opacity?: number;
    }
  | { type: "circle"; x: number; y: number; r: number; fill: Ink }
  | {
      type: "text";
      x: number;
      y: number;
      text: string;
      ink: Ink;
      size?: number;
      anchor?: "start" | "middle" | "end";
      isBold?: boolean;
    }
);

export type Drawing = {
  width: number;
  height: number;
  shapes: Shape[];
  /** Where to show a spot's details. */
  at: Map<string, { x: number; y: number }>;
  /** Where the lines are, for charts that have them. */
  plot?: { left: number; right: number; top: number; bottom: number };
  /** The names of the colors, when they aren't written on the chart. */
  legend: { label: string; ink: Ink }[];
};

export function formatValue(value: number | null, measure: Measure) {
  if (value === null) return "–";
  if (measure === "percent" || measure === "share") {
    return `${value.toFixed(value !== 0 && Math.abs(value) < 10 ? 1 : 0)}%`;
  }
  return value.toLocaleString("en-US", {
    maximumFractionDigits: measure === "average" ? 1 : 0,
  });
}

const FONT = 12;
/** Roughly how wide text is. It only has to be close. */
const widthOf = (text: string, size = FONT) => text.length * size * 0.54;
export function shorten(text: string, width: number, size = FONT) {
  const room = Math.floor(width / (size * 0.54));
  return text.length > room
    ? `${text.slice(0, Math.max(1, room - 1)).trimEnd()}…`
    : text;
}

/** Round numbers for an axis that covers `low` to `high`. */
export function ticksFor(low: number, high: number) {
  const rough = (high - low || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].find((size) => size * power >= rough)! * power;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.max(first + 1, Math.ceil(high / step - 1e-9));
  return Array.from({ length: last - first + 1 }, (_, index) =>
    Number(((first + index) * step).toFixed(6)),
  );
}

type Input = {
  kind: ChartKind;
  measure: Measure;
  result: Result;
  width: number;
  /** The palette color for a chart with one series. */
  color: number;
  hasLabels: boolean;
  isLevels: boolean;
};

const key = (series: number, cat: number) => `${series},${cat}`;

function start({ width }: Input): Drawing {
  return { width, height: 0, shapes: [], at: new Map(), legend: [] };
}

/** A few levels run from red to blue. Everything else uses the series colors. */
const inkFor = ({ result, color, isLevels }: Input, index: number): Ink =>
  isLevels ? `d${index}` : `s${result.series.length === 1 ? color : index}`;

function addLegend(drawing: Drawing, input: Input) {
  if (input.result.series.length > 1) {
    drawing.legend = input.result.series.map(({ label }, index) => ({
      label,
      ink: inkFor(input, index),
    }));
  }
}

function allValues({ cells }: Result) {
  return cells.flat().flatMap(({ value }) => (value === null ? [] : [value]));
}

/** Gridlines and their numbers, for a chart with values going up. */
function addValueAxis(
  { shapes }: Drawing,
  { measure }: Input,
  ticks: number[],
  y: (value: number) => number,
  left: number,
  right: number,
) {
  for (const tick of ticks) {
    shapes.push(
      {
        type: "line",
        x1: left,
        x2: right,
        y1: y(tick),
        y2: y(tick),
        stroke: "grid",
        width: 1,
      },
      {
        type: "text",
        x: left - 8,
        y: y(tick) + 4,
        text: measure === "percent" ? `${tick}%` : tick.toLocaleString("en-US"),
        ink: "muted",
        anchor: "end",
      },
    );
  }
}

/** Names under a chart, leaving some out if they'd overlap. */
function addNames(
  { shapes }: Drawing,
  { result: { cats } }: Input,
  x: (index: number) => number,
  y: number,
  band: number,
) {
  const longest = Math.max(...cats.map(({ label }) => widthOf(label)));
  // Names that aren't in any order all matter, so those get shortened instead.
  const isOrdered =
    cats.every(({ label }) => /\d|day$/.test(label)) || cats.length > 14;
  // Months and weekdays have short names that everyone knows.
  const isLong =
    longest + 6 > band &&
    cats.every(({ label }) => /^[A-Z][a-z]+$/.test(label)) &&
    cats.some(({ label }) => /(day|ber|uary)$/.test(label));
  const every =
    isOrdered && !isLong ? Math.max(1, Math.ceil((longest + 10) / band)) : 1;
  cats.forEach(({ label }, index) => {
    if (index % every !== 0) return;
    shapes.push({
      type: "text",
      x: x(index),
      y,
      text: isLong
        ? label.slice(0, 3)
        : every === 1
          ? shorten(label, band - 6)
          : label,
      ink: "muted",
      anchor: "middle",
    });
  });
}

function drawLine(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, width, measure, hasLabels } = input;
  const { cats, series, cells, forecast } = result;
  const values = allValues(result);
  const low = Math.min(...values);
  const high = Math.max(...values);
  // Lines may start above 0, or a change of a few points couldn't be seen.
  const spread = high - low || Math.abs(high) || 1;
  const from =
    measure === "total" && low < spread * 2
      ? 0
      : Math.max(0, low - spread * 0.15);
  const top = high + spread * 0.1;
  const ticks = ticksFor(
    from,
    measure === "percent" ? Math.min(100, top) : top,
  );
  const left = 52;
  const right = width - 20;
  const bottom = 270;
  const y = (value: number) =>
    bottom - ((value - ticks[0]) / (ticks.at(-1)! - ticks[0])) * (bottom - 16);
  const band = (right - left) / cats.length;
  const x = (index: number) => left + band * (index + 0.5);
  addValueAxis(drawing, input, ticks, y, left, right);
  addNames(drawing, input, x, bottom + 20, band);

  // The first line is drawn last, so it's on top.
  for (let s = series.length - 1; s >= 0; s--) {
    const ink = inkFor(input, s);
    let path = "";
    let isPen = false;
    cells[s].forEach(({ value }, c) => {
      if (value === null) {
        isPen = false;
        return;
      }
      const point = `${x(c).toFixed(1)} ${y(value).toFixed(1)}`;
      if (forecast && c === cats.length - 1 && isPen) {
        const before = cells[s][c - 1].value!;
        shapes.push({
          type: "path",
          d: `M${x(c - 1).toFixed(1)} ${y(before).toFixed(1)}L${point}`,
          stroke: ink,
          width: 2,
          isDashed: true,
        });
      } else path += `${isPen ? "L" : "M"}${point}`;
      isPen = true;
    });
    if (path) shapes.push({ type: "path", d: path, stroke: ink, width: 2 });
    cells[s].forEach(({ value }, c) => {
      if (value === null) return;
      if (band > 18 || cells[s][c - 1]?.value === null) {
        shapes.push({ type: "circle", x: x(c), y: y(value), r: 4, fill: ink });
      }
      // Bigger than the point, so it's easy to touch.
      shapes.push({
        type: "circle",
        x: x(c),
        y: y(value),
        r: Math.min(12, Math.max(6, band / 2)),
        fill: "none",
        spot: [s, c],
      });
      at.set(key(s, c), { x: x(c), y: y(value) });
    });
    if (hasLabels && series.length === 1 && band > 40) {
      cells[s].forEach(({ value }, c) => {
        if (value === null) return;
        shapes.push({
          type: "text",
          x: x(c),
          y: y(value) - 10,
          text: formatValue(value, measure),
          ink: "text",
          anchor: "middle",
        });
      });
    }
  }
  addLegend(drawing, input);
  drawing.plot = { left, right, top: 8, bottom };
  drawing.height = bottom + 32;
  return drawing;
}

function drawColumns(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, measure, hasLabels, width } = input;
  const { cats, series, cells, forecast } = result;
  const left = 52;
  const right = width - 12;
  const bottom = 270;
  const ticks = ticksFor(0, Math.max(...allValues(result), 0) || 1);
  const y = (value: number) => bottom - (value / ticks.at(-1)!) * (bottom - 24);
  const band = (right - left) / cats.length;
  const bar = Math.max(2, Math.min(44, (band * 0.8) / series.length - 2));
  const group = (bar + 2) * series.length - 2;
  addValueAxis(drawing, input, ticks, y, left, right);
  addNames(
    drawing,
    input,
    (index) => left + band * (index + 0.5),
    bottom + 20,
    band,
  );
  cats.forEach((_, c) => {
    series.forEach((__, s) => {
      const { value, isHidden } = cells[s][c];
      const x = left + band * (c + 0.5) - group / 2 + s * (bar + 2);
      at.set(key(s, c), { x: x + bar / 2, y: y(value ?? 0) });
      if (isHidden) {
        shapes.push({
          type: "text",
          x: x + bar / 2,
          y: bottom - 6,
          text: "*",
          ink: "muted",
          anchor: "middle",
          spot: [s, c],
        });
      }
      if (value === null) return;
      const isForecast = forecast && c === cats.length - 1;
      shapes.push({
        type: "rect",
        x,
        y: y(value),
        w: bar,
        h: bottom - y(value),
        fill: isForecast ? "forecast" : inkFor(input, s),
        round: 4,
        spot: [s, c],
      });
      const text = formatValue(value, measure);
      if (hasLabels && widthOf(text) < bar + 14 / series.length) {
        shapes.push({
          type: "text",
          x: x + bar / 2,
          y: y(value) - 6,
          text,
          ink: "text",
          anchor: "middle",
        });
      }
    });
  });
  addLegend(drawing, input);
  drawing.height = bottom + 32;
  return drawing;
}

function drawBars(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, measure, width } = input;
  const { cats, series, cells, forecast } = result;
  const left = Math.min(
    width * 0.38,
    Math.max(...cats.map(({ label }) => widthOf(label))) + 20,
  );
  const room = width - left - 58;
  const most = Math.max(...allValues(result), 0) || 1;
  const bar = series.length > 1 ? 12 : 18;
  let y = 6;
  cats.forEach(({ label }, c) => {
    const height = (bar + 2) * series.length - 2;
    shapes.push({
      type: "text",
      x: left - 10,
      y: y + height / 2 + 4,
      text: shorten(label, left - 12),
      ink: "text",
      anchor: "end",
    });
    series.forEach((_, s) => {
      const { value, isHidden } = cells[s][c];
      const w = Math.max(value ? 2 : 0, ((value ?? 0) / most) * room);
      const isForecast = forecast && c === cats.length - 1;
      at.set(key(s, c), { x: left + w, y });
      shapes.push(
        {
          type: "rect",
          x: left,
          y,
          w,
          h: bar,
          fill: isForecast ? "forecast" : inkFor(input, s),
          round: 4,
        },
        // The number is always there, since bars have room for it.
        {
          type: "text",
          x: left + w + 6,
          y: y + bar / 2 + 4,
          text: isHidden ? "* small group" : formatValue(value, measure),
          ink: isHidden ? "muted" : "text",
        },
        {
          type: "rect",
          x: left,
          y: y - 1,
          w: room + 56,
          h: bar + 2,
          fill: "none",
          spot: [s, c],
        },
      );
      y += bar + 2;
    });
    y += series.length > 1 ? 12 : 8;
  });
  shapes.push({
    type: "line",
    x1: left,
    x2: left,
    y1: 2,
    y2: y - 4,
    stroke: "grid",
    width: 1,
  });
  addLegend(drawing, input);
  drawing.height = y;
  return drawing;
}

function drawStacked(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, measure, width, hasLabels, isLevels } = input;
  const { cats, series, cells } = result;
  const left = Math.min(
    width * 0.38,
    Math.max(...cats.map(({ label }) => widthOf(label))) + 20,
  );
  const totals = cats.map((_, c) =>
    series.reduce((sum, __, s) => sum + (cells[s][c].value ?? 0), 0),
  );
  const isShare = measure === "share";
  const room = width - left - (isShare ? 8 : 58);
  const most = isShare ? 100 : Math.max(...totals) || 1;
  const bar = 24;
  cats.forEach(({ label }, c) => {
    const y = 6 + c * (bar + 10);
    shapes.push({
      type: "text",
      x: left - 10,
      y: y + bar / 2 + 4,
      text: shorten(label, left - 12),
      ink: "text",
      anchor: "end",
    });
    if (series.every((_, s) => cells[s][c].value === null)) {
      shapes.push({
        type: "text",
        x: left + 6,
        y: y + bar / 2 + 4,
        text: "* small group",
        ink: "muted",
      });
      return;
    }
    let x = left;
    series.forEach((_, s) => {
      const { value } = cells[s][c];
      if (!value) return;
      const w = (value / most) * room;
      // A gap between parts, so they don't run together.
      shapes.push({
        type: "rect",
        x,
        y,
        w: Math.max(1, w - 2),
        h: bar,
        fill: inkFor(input, s),
        round: 2,
        spot: [s, c],
      });
      const text = formatValue(value, measure);
      if (hasLabels && w > widthOf(text) + 8) {
        const ink = isLevels ? `dt${s}` : s === 3 ? "black" : "white";
        shapes.push({
          type: "text",
          x: x + (w - 2) / 2,
          y: y + bar / 2 + 4,
          text,
          ink,
          anchor: "middle",
        });
      }
      at.set(key(s, c), { x: x + w / 2, y });
      x += w;
    });
    if (!isShare) {
      shapes.push({
        type: "text",
        x: x + 4,
        y: y + bar / 2 + 4,
        text: formatValue(totals[c], measure),
        ink: "text",
      });
    }
  });
  addLegend(drawing, input);
  drawing.height = 6 + cats.length * (bar + 10);
  return drawing;
}

function drawHeatmap(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, measure, width } = input;
  const { cats, series, cells } = result;
  const left = Math.min(
    width * 0.34,
    Math.max(...series.map(({ label }) => widthOf(label))) + 14,
  );
  const w = (width - left) / cats.length;
  const h = 36;
  const values = allValues(result);
  const low = measure === "total" ? 0 : Math.min(...values);
  const range = Math.max(...values) - low || 1;
  cats.forEach(({ label }, c) =>
    shapes.push({
      type: "text",
      x: left + w * (c + 0.5),
      y: 14,
      text: shorten(label, w - 4),
      ink: "muted",
      anchor: "middle",
    }),
  );
  series.forEach(({ label }, s) => {
    const y = 24 + s * h;
    shapes.push({
      type: "text",
      x: left - 10,
      y: y + h / 2 + 4,
      text: shorten(label, left - 12),
      ink: "text",
      anchor: "end",
    });
    cats.forEach((_, c) => {
      const { value, isHidden } = cells[s][c];
      const step = value === null ? 0 : Math.round(((value - low) / range) * 8);
      const x = left + w * c;
      shapes.push(
        {
          type: "rect",
          x: x + 1,
          y: y + 1,
          w: w - 2,
          h: h - 2,
          fill: value === null ? "blank" : `q${step}`,
          round: 4,
          spot: [s, c],
        },
        {
          type: "text",
          x: x + w / 2,
          y: y + h / 2 + 4,
          text: isHidden
            ? "*"
            : w < 34 && measure === "percent"
              ? (value ?? 0).toFixed(0)
              : formatValue(value, measure),
          ink: value === null ? "muted" : `t${step}`,
          anchor: "middle",
        },
      );
      at.set(key(s, c), { x: x + w / 2, y });
    });
  });
  drawing.height = 26 + series.length * h;
  return drawing;
}

/** Moves labels down until none overlap, keeping their order. */
function spread(places: { index: number; y: number }[], gap: number) {
  const sorted = places.toSorted((a, b) => a.y - b.y);
  sorted.forEach((place, index) => {
    if (index > 0) place.y = Math.max(place.y, sorted[index - 1].y + gap);
  });
  return new Map(sorted.map(({ index, y }) => [index, y]));
}

function drawSlope(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, measure, width } = input;
  const { cats, series, cells } = result;
  const names = Math.max(...series.map(({ label }) => widthOf(label))) + 48;
  const x1 = 56;
  const x2 = Math.max(width * 0.45, width - Math.min(names, width * 0.45));
  const values = allValues(result);
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const height = Math.max(200, series.length * 26);
  const y = (value: number) => 34 + (1 - (value - low) / range) * height;
  for (const [index, x] of [x1, x2].entries()) {
    shapes.push(
      {
        type: "line",
        x1: x,
        x2: x,
        y1: 24,
        y2: 44 + height,
        stroke: "grid",
        width: 1,
      },
      {
        type: "text",
        x,
        y: 14,
        text: cats[index]?.label ?? "",
        ink: "muted",
        anchor: "middle",
      },
    );
  }
  const lines = series.flatMap((_, s) => {
    const [before, after] = [cells[s][0]?.value, cells[s][1]?.value];
    return before == null || after == null ? [] : [{ s, before, after }];
  });
  const starts = spread(
    lines.map(({ s, before }) => ({ index: s, y: y(before) })),
    15,
  );
  const ends = spread(
    lines.map(({ s, after }) => ({ index: s, y: y(after) })),
    15,
  );
  for (const { s, before, after } of lines) {
    const ink = inkFor(input, s);
    shapes.push(
      {
        type: "line",
        x1,
        x2,
        y1: y(before),
        y2: y(after),
        stroke: ink,
        width: 2,
      },
      { type: "circle", x: x1, y: y(before), r: 5, fill: ink, spot: [s, 0] },
      { type: "circle", x: x2, y: y(after), r: 5, fill: ink, spot: [s, 1] },
      {
        type: "text",
        x: x1 - 10,
        y: starts.get(s)! + 4,
        text: formatValue(before, measure),
        ink: "text",
        anchor: "end",
      },
      {
        type: "text",
        x: x2 + 10,
        y: ends.get(s)! + 4,
        text: shorten(
          `${formatValue(after, measure)}  ${series[s].label}`,
          width - x2 - 12,
        ),
        ink: "text",
      },
    );
    at.set(key(s, 0), { x: x1, y: y(before) });
    at.set(key(s, 1), { x: x2, y: y(after) });
  }
  drawing.height = Math.max(
    54 + height,
    ...[...ends.values()].map((end) => end + 12),
  );
  return drawing;
}

function drawFlow(input: Input): Drawing {
  const drawing = start(input);
  const { shapes, at } = drawing;
  const { result, width } = input;
  const { cats, series, cells } = result;
  const sides = ["Joined", "Left"].map((name) => {
    const s = series.findIndex((item) => item.key === name);
    const items =
      s < 0
        ? []
        : cats.flatMap((cat, c) => {
            const { value } = cells[s][c];
            return value ? [{ s, c, label: cat.label, value }] : [];
          });
    return { items, total: items.reduce((sum, { value }) => sum + value, 0) };
  });
  const most = Math.max(...sides.map(({ total }) => total)) || 1;
  const rows = Math.max(...sides.map(({ items }) => items.length), 1);
  const gap = 14;
  const height = Math.max(180, rows * 34);
  const scale = (height - gap * (rows - 1)) / most;
  const block = 12;
  const names = Math.min(width * 0.36, 230);
  const middle = width / 2;
  sides.forEach(({ items, total }, side) => {
    const isLeft = side === 0;
    const edge = isLeft ? names : width - names - block;
    const inner = isLeft ? middle - block : middle;
    const ink = isLeft ? "s2" : "s1";
    let y = 30 + (height - total * scale - gap * (items.length - 1)) / 2;
    let mid = 30 + (height - total * scale) / 2;
    shapes.push({
      type: "rect",
      x: inner,
      y: mid,
      w: block,
      h: Math.max(1, total * scale),
      fill: ink,
    });
    shapes.push({
      type: "text",
      x: isLeft ? middle - 20 : middle + 20,
      y: 16,
      text: `${total} ${isLeft ? "joined" : "left"}`,
      ink: "text",
      anchor: isLeft ? "end" : "start",
      isBold: true,
    });
    for (const { s, c, label, value } of items) {
      const h = value * scale;
      const [a, b] = isLeft ? [edge + block, inner] : [edge, inner + block];
      const bend = (a + b) / 2;
      shapes.push(
        {
          type: "path",
          d: `M${a} ${y}C${bend} ${y} ${bend} ${mid} ${b} ${mid}L${b} ${mid + h}C${bend} ${mid + h} ${bend} ${y + h} ${a} ${y + h}Z`,
          fill: ink,
          opacity: 0.3,
          spot: [s, c],
        },
        {
          type: "rect",
          x: edge,
          y,
          w: block,
          h: Math.max(1, h),
          fill: ink,
          spot: [s, c],
        },
        {
          type: "text",
          x: isLeft ? edge - 8 : edge + block + 8,
          y: y + h / 2 + 4,
          text: `${shorten(label.replace("Joined in ", ""), names - 40)}: ${value}`,
          ink: "text",
          anchor: isLeft ? "end" : "start",
        },
      );
      at.set(key(s, c), { x: edge + block / 2, y });
      y += h + gap;
      mid += h;
    }
  });
  drawing.height = height + 44;
  return drawing;
}

const drawings: Partial<Record<ChartKind, (input: Input) => Drawing>> = {
  line: drawLine,
  columns: drawColumns,
  bars: drawBars,
  stacked: drawStacked,
  heatmap: drawHeatmap,
  slope: drawSlope,
  flow: drawFlow,
};

/** Works out where everything on a chart goes. */
export const draw = (input: Input) => (drawings[input.kind] ?? drawBars)(input);
