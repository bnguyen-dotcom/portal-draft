"use client";

import {
  type CSSProperties,
  type ReactNode,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";
import { contrast } from "../../lib/color";
import type { ChartLook } from "../../lib/look";
import { secondaryClass } from "../grades/styles";
import DataTable from "../lists/data-table";
import { saveChart } from "../settings/actions";
import CustomColor from "../settings/custom-color";
import { loadChart } from "./actions";
import type { ChartTeacher } from "./chart-data";
import {
  type ChartQuery,
  type ChartResult,
  type ChartRow,
  chartTypes,
  type ChartType,
  chartTypesFor,
  gradeLabel,
  grades,
  type Grouping,
  groupings,
  isSortable,
  isTimeline,
  type MeasureName,
  measures,
  measuresFor,
} from "./chart-options";
import { HorizontalPlot, type Point, VerticalPlot } from "./plots";

// Checked for contrast and color blindness on light and dark backgrounds.
const colors = {
  Blue: "[--series:#257de0] dark:[--series:#338ced]",
  Orange: "[--series:#f47230] dark:[--series:#e76624]",
  Aqua: "[--series:#00b894] dark:[--series:#00a888]",
  Yellow: "[--series:#f2a600] dark:[--series:#d28e05]",
  Pink: "[--series:#ee7fac] dark:[--series:#e24d8b]",
  Green: "[--series:#008a17] dark:[--series:#0aac23]",
  Violet: "[--series:#6a4ce2] dark:[--series:#9887ef]",
  Red: "[--series:#ec4647] dark:[--series:#eb6263]",
};
type Color = keyof typeof colors;
const isColor = (name: string): name is Color => Object.hasOwn(colors, name);

/** A warning for colors that nearly match the background. */
function describeContrast(hex: string) {
  if (contrast(hex, "#ffffff") < 2) {
    return "This is hard to see on a light background.";
  }
  if (contrast(hex, "#09090b") < 2) {
    return "This is hard to see on a dark background.";
  }
}

const controlClass =
  "h-10 w-full min-w-0 rounded-lg border border-zinc-400 bg-white px-2 font-normal outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 disabled:opacity-60 dark:border-zinc-600 dark:bg-zinc-950 dark:scheme-dark";
const choiceClass =
  "flex h-10 cursor-pointer items-center px-3 text-sm first:rounded-l-lg last:rounded-r-lg hover:bg-zinc-100 has-checked:bg-blue-600 has-checked:font-medium has-checked:text-white has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:hover:bg-zinc-900 dark:has-checked:bg-blue-600";

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      {children}
    </label>
  );
}

/** Round axis values that cover `low` to `high`. */
function niceTicks(low: number, high: number, isWhole: boolean) {
  const rough = (high - low || 1) / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const size = [1, 2, 5, 10].find((step) => step * power >= rough)! * power;
  const step = isWhole ? Math.max(1, size) : size;
  const first = Math.floor(low / step + 1e-9);
  const last = Math.max(first + 1, Math.ceil(high / step - 1e-9));
  return Array.from({ length: last - first + 1 }, (_, i) =>
    Number(((first + i) * step).toFixed(6)),
  );
}

/** The year a date's school year began, to break lines over the summer. */
const startYear = (key: string) =>
  Number(key.slice(0, 4)) - (key.slice(5, 7) < "07" ? 1 : 0);

const formatNumber = (value: number) => value.toLocaleString("en-US");

function toPoints(rows: ChartRow[], groupBy: Grouping, name: MeasureName) {
  const { part, whole, isRate, unit } = measures[name];
  return rows
    .filter((row) => !isRate || whole(row) > 0)
    .map((row, index, all): Point => {
      const of =
        groupBy === "reason"
          ? ""
          : ` of ${formatNumber(whole(row))}${name === "chronic" ? "" : " enrolled"}`;
      return {
        key: row.key,
        label: row.label,
        title: row.title,
        value: isRate ? (part(row) / whole(row)) * 100 : part(row),
        detail: `${formatNumber(part(row))}${of} ${unit}${
          row.students !== null && name !== "chronic"
            ? `, ${formatNumber(row.students)} students`
            : ""
        }`,
        startsLine:
          isTimeline(groupBy) &&
          (index === 0 ||
            (groupBy !== "year" &&
              startYear(row.key) !== startYear(all[index - 1].key))),
      };
    });
}

type Props = {
  look: ChartLook;
  initialQuery: ChartQuery;
  initialResult: ChartResult;
  schools: { school_id: string; school_name: string }[];
  teachers: ChartTeacher[];
  canSeeAllSchools: boolean;
  /** Teachers only ever see their own students. */
  isTeacher: boolean;
  /** Date ranges to pick from. The first is all of the attendance on file. */
  ranges: { label: string; from: string; to: string }[];
};

export default function AttendanceChart({
  look: savedLook,
  initialQuery,
  initialResult,
  schools,
  teachers,
  canSeeAllSchools,
  isTeacher,
  ranges,
}: Props) {
  const [query, setQuery] = useState(initialQuery);
  const [result, setResult] = useState(initialResult);
  const [isPending, startTransition] = useTransition();
  const latest = useRef(0);

  const [measureChoice, setMeasure] = useState<MeasureName>("attendance");
  const [typeChoice, setType] = useState<ChartType>("line");
  const [look, setLook] = useState(savedLook);
  const color = look.color;
  const saving = useRef<ReturnType<typeof setTimeout>>(undefined);
  const settingsId = useId();
  const [order, setOrder] = useState<"high" | "low" | "name">("high");
  const [limit, setLimit] = useState(10);

  const { from: earliest, to: today } = ranges[0];

  /** Changes the look now, and saves it once they stop, such as dragging. */
  function changeLook(changes: Partial<ChartLook>) {
    const next = { ...look, ...changes };
    setLook(next);
    clearTimeout(saving.current);
    saving.current = setTimeout(() => {
      saveChart(next).catch(() => {});
    }, 500);
  }

  function change(changes: Partial<ChartQuery>) {
    const next = { ...query, ...changes };
    setQuery(next);
    // A date that's still being typed can be blank or in the year 0002.
    const isTyping = [next.from, next.to].some((day) => !day || day < earliest);
    const request = ++latest.current;
    if (isTyping) return;
    startTransition(async () => {
      const loaded = await loadChart(next).catch((): ChartResult => ({
        error: "Couldn't load the chart. Check your connection and try again.",
      }));
      // Skip answers to questions the user has since changed.
      if (request === latest.current) {
        startTransition(() => setResult(loaded));
      }
    });
  }

  // The controls follow the choice right away; the chart follows its data.
  const allowed = <T,>(options: T[], choice: T) =>
    options.includes(choice) ? choice : options[0];
  const measureOptions = measuresFor(query.groupBy);
  const typeOptions = chartTypesFor(query.groupBy);
  const range = ranges.find(
    (item) => item.from === query.from && item.to === query.to,
  );
  const schoolTeachers = teachers.filter(
    (teacher) => teacher.school_id === query.schoolId,
  );
  const isIncomplete = [query.from, query.to].some(
    (day) => !day || day < earliest,
  );

  let content: ReactNode;
  if ("error" in result) {
    content = (
      <p
        role="alert"
        className="py-10 text-center text-red-600 dark:text-red-400"
      >
        {result.error}
      </p>
    );
  } else {
    const { groupBy, rows } = result;
    const name = allowed(measuresFor(groupBy), measureChoice);
    const type = allowed(chartTypesFor(groupBy), typeChoice);
    const { isRate, label } = measures[name];
    const all = toPoints(rows, groupBy, name);
    if (isSortable(groupBy) && order !== "name") {
      all.sort((a, b) =>
        order === "high" ? b.value - a.value : a.value - b.value,
      );
    }
    const points = isSortable(groupBy) ? all.slice(0, limit) : all;
    const format = (value: number) =>
      isRate ? `${value.toFixed(1)}%` : formatNumber(value);
    const values = points.map((point) => point.value);
    // Attendance rates are all close to 100%, so zoom in where that's fair.
    // Bars and areas show size by length, so they always start at zero.
    const isZoomed =
      name === "attendance" && (type === "line" || type === "dots");
    const ticks = niceTicks(
      isZoomed ? Math.min(...values, 99) : 0,
      Math.max(...values),
      !isRate,
    ).filter((tick) => !isRate || tick <= 100);
    const tickFormat = (value: number) =>
      isRate ? `${Number(value.toFixed(2))}%` : formatNumber(value);
    const isHorizontal =
      type === "bars" || (type === "dots" && !isTimeline(groupBy));
    const Plot = isHorizontal ? HorizontalPlot : VerticalPlot;
    const heading = `${label} by ${groupings[groupBy].toLowerCase()}`;

    content =
      points.length === 0 ? (
        <p className="py-10 text-center text-zinc-600 dark:text-zinc-400">
          No attendance matches these choices.
        </p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h3 className="font-semibold">{heading}</h3>
            {isSortable(groupBy) && (
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <select
                  aria-label="Order"
                  value={order}
                  onChange={(event) =>
                    setOrder(event.target.value as typeof order)
                  }
                  className={`${controlClass} w-auto!`}
                >
                  <option value="high">Highest first</option>
                  <option value="low">Lowest first</option>
                  <option value="name">By name</option>
                </select>
                {all.length > 10 && (
                  <select
                    aria-label="How many to show"
                    value={limit}
                    onChange={(event) => setLimit(Number(event.target.value))}
                    className={`${controlClass} w-auto!`}
                  >
                    <option value={10}>Show 10</option>
                    <option value={25}>Show 25</option>
                    <option value={50}>Show 50</option>
                    <option value={100000}>Show all {all.length}</option>
                  </select>
                )}
              </div>
            )}
          </div>
          <Plot
            key={`${groupBy} ${isHorizontal}`}
            points={points}
            type={type}
            ticks={ticks}
            format={
              isRate
                ? (value) =>
                    ticks.includes(value) ? tickFormat(value) : format(value)
                : format
            }
            summary={`${heading}, ${points.length} values. Use the arrow keys to read each one, or open the table below.`}
          />
          <div className="mt-3 space-y-1 text-sm text-zinc-600 dark:text-zinc-400">
            {isZoomed && ticks[0] > 0 && (
              <p>The scale starts at {tickFormat(ticks[0])}, not zero.</p>
            )}
            {name === "chronic" && (
              <p>
                Chronically absent means missing 10% or more of the days between
                these dates.
              </p>
            )}
            {(groupBy === "teacher" || query.teacherId || isTeacher) && (
              <p>
                Attendance is taken once a day, so a teacher&apos;s figure
                covers the full days of every student in their classes. Students
                with several teachers count for each one.
              </p>
            )}
          </div>
          <details className="mt-4 text-sm">
            <summary className="cursor-pointer font-medium text-blue-600 dark:text-blue-400">
              Show as a table
            </summary>
            <div
              tabIndex={0}
              role="region"
              aria-label={`${heading}, table`}
              className="mt-2 max-h-96 overflow-auto"
            >
              <DataTable
                key={`${groupBy} ${name}`}
                inCard
                columns={[
                  {
                    key: "group",
                    label: groupings[groupBy],
                    ...(isTimeline(groupBy)
                      ? { type: "date" as const, pick: true }
                      : groupBy === "grade" && { type: "grade" as const }),
                  },
                  { key: "value", label, type: "number" },
                  { key: "detail", label: "Based on", plain: true },
                ]}
                rows={all.map(({ key, title, value, detail }) => ({
                  id: key,
                  values: [title, Number(value.toFixed(1)), detail],
                  // Months, weekdays and grades go in their own order, not by name.
                  order: isSortable(groupBy) ? [] : [key],
                  cells: [title, format(value), detail],
                }))}
              />
            </div>
          </details>
        </>
      );
  }

  const summary = [
    `${measures[allowed(measureOptions, measureChoice)].label} by ${groupings[query.groupBy].toLowerCase()}`,
    range?.label ?? `${query.from} to ${query.to}`,
    schools.find(({ school_id }) => school_id === query.schoolId)
      ?.school_name ?? (canSeeAllSchools ? "All schools" : ""),
    query.grade ? gradeLabel(query.grade) : "All grades",
    schoolTeachers.find(({ teacher_id }) => teacher_id === query.teacherId)
      ?.name,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className={isColor(color) ? colors[color] : ""}
      style={
        isColor(color)
          ? undefined
          : ({ "--series": look.custom } as CSSProperties)
      }
    >
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-expanded={!look.hidden}
          aria-controls={settingsId}
          onClick={() => changeLook({ hidden: !look.hidden })}
          className={secondaryClass}
        >
          {look.hidden ? "Show settings" : "Hide settings"}
        </button>
        {look.hidden && (
          <p className="text-sm text-zinc-600 dark:text-zinc-400">{summary}</p>
        )}
      </div>
      <div id={settingsId} hidden={look.hidden}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Field label="Show">
            <select
              value={allowed(measureOptions, measureChoice)}
              onChange={(event) =>
                setMeasure(event.target.value as MeasureName)
              }
              className={controlClass}
            >
              {measureOptions.map((name) => (
                <option key={name} value={name}>
                  {measures[name].label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Plot by">
            <select
              value={query.groupBy}
              onChange={(event) =>
                change({ groupBy: event.target.value as Grouping })
              }
              className={controlClass}
            >
              {Object.entries(groupings).map(([name, label]) => (
                <option key={name} value={name}>
                  {label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="From">
            <input
              type="date"
              value={query.from}
              min={earliest}
              max={today}
              onChange={(event) => change({ from: event.target.value })}
              className={controlClass}
            />
          </Field>
          <Field label="To">
            <input
              type="date"
              value={query.to}
              min={earliest}
              max={today}
              onChange={(event) => change({ to: event.target.value })}
              className={controlClass}
            />
          </Field>
          <Field label="Quick dates">
            <select
              value={range?.label ?? ""}
              onChange={(event) => {
                const picked = ranges.find(
                  (item) => item.label === event.target.value,
                );
                if (picked) change({ from: picked.from, to: picked.to });
              }}
              className={controlClass}
            >
              {!range && <option value="">Custom dates</option>}
              {ranges.map((item) => (
                <option key={item.label}>{item.label}</option>
              ))}
            </select>
          </Field>
          <Field label="School">
            <select
              value={query.schoolId}
              onChange={(event) =>
                change({ schoolId: event.target.value, teacherId: "" })
              }
              className={controlClass}
            >
              {canSeeAllSchools && <option value="">All schools</option>}
              {schools.map((school) => (
                <option key={school.school_id} value={school.school_id}>
                  {school.school_name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Grade">
            <select
              value={query.grade}
              onChange={(event) => change({ grade: event.target.value })}
              className={controlClass}
            >
              <option value="">All grades</option>
              {grades.map((grade) => (
                <option key={grade} value={grade}>
                  {gradeLabel(grade)}
                </option>
              ))}
            </select>
          </Field>
          {!isTeacher && (
            <Field label="Teacher">
              <select
                value={query.teacherId}
                disabled={!query.schoolId}
                onChange={(event) => change({ teacherId: event.target.value })}
                className={controlClass}
              >
                <option value="">
                  {query.schoolId ? "All teachers" : "Choose a school first"}
                </option>
                {schoolTeachers.map((teacher) => (
                  <option key={teacher.teacher_id} value={teacher.teacher_id}>
                    {teacher.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-start gap-x-6 gap-y-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-medium">Chart type</legend>
            <div className="flex w-max divide-x divide-zinc-300 rounded-lg border border-zinc-300 dark:divide-zinc-700 dark:border-zinc-700">
              {typeOptions.map((name) => (
                <label key={name} className={choiceClass}>
                  <input
                    type="radio"
                    name="chart-type"
                    className="sr-only"
                    checked={allowed(typeOptions, typeChoice) === name}
                    onChange={() => setType(name)}
                  />
                  {chartTypes[name]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="mb-1 text-sm font-medium">
              Color: {isColor(color) ? color : "Custom"}
            </legend>
            <div className="flex h-10 flex-wrap items-center gap-2">
              {(Object.keys(colors) as Color[]).map((name) => (
                <label
                  key={name}
                  title={name}
                  className={`size-7 cursor-pointer rounded-full bg-(--series) ring-offset-2 ring-offset-white has-checked:ring-2 has-checked:ring-zinc-900 has-focus-visible:outline-2 has-focus-visible:outline-offset-4 has-focus-visible:outline-blue-600 dark:ring-offset-zinc-950 dark:has-checked:ring-zinc-100 ${colors[name]}`}
                >
                  <input
                    type="radio"
                    name="chart-color"
                    aria-label={name}
                    className="sr-only"
                    checked={color === name}
                    onChange={() => changeLook({ color: name })}
                  />
                </label>
              ))}
              <label
                title="Custom color"
                className="flex h-8 cursor-pointer items-center gap-2 rounded-full border border-zinc-300 px-2 text-sm hover:bg-zinc-100 has-checked:border-blue-600 has-checked:ring-1 has-checked:ring-blue-600 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900"
              >
                <input
                  type="radio"
                  name="chart-color"
                  className="sr-only"
                  checked={!isColor(color)}
                  onChange={() => changeLook({ color: "Custom" })}
                />
                <span
                  aria-hidden="true"
                  className="size-5 rounded-full"
                  style={{ background: look.custom }}
                />
                Custom
              </label>
            </div>
            {!isColor(color) && (
              <CustomColor
                value={look.custom}
                note={describeContrast(look.custom)}
                onChange={(custom) => changeLook({ custom })}
              />
            )}
          </fieldset>
        </div>
      </div>
      <p
        role="status"
        className="mt-2 min-h-5 text-sm text-zinc-600 dark:text-zinc-400"
      >
        {isIncomplete
          ? `Choose dates from ${earliest} on.`
          : isPending
            ? "Loading…"
            : ""}
      </p>

      <div
        aria-busy={isPending}
        className={`mt-2 min-h-80 transition-opacity ${isPending ? "opacity-50" : ""}`}
      >
        {content}
      </div>
    </div>
  );
}
