import { type ReportId, reportOf } from "./catalog";
import type { Options } from "./options";
import type { Result } from "./result";
import { formatValue } from "./shapes";

const points = (change: number, isPercent: boolean) =>
  isPercent
    ? `${Math.abs(change).toFixed(1)} points`
    : Math.abs(change).toLocaleString("en-US", { maximumFractionDigits: 1 });

/** Says in a sentence or two what a chart shows, or "" if there's little to say. */
export function insightFor(id: ReportId, options: Options, result: Result) {
  const { measure, good, unit } = reportOf(id);
  const { cats, series, cells, people } = result;
  const show = (value: number) => formatValue(value, measure);
  const isPercent = measure === "percent" || measure === "share";
  const judge = (change: number) =>
    !good || change === 0
      ? ""
      : change > 0 === (good === "up")
        ? ", which is better"
        : ", which is worse";

  if (people) {
    if (people.length === 0) return "";
    const total = people.length + result.left;
    const noun = total === 1 ? "student has" : "students have";
    if (id === "missing") {
      return `${total} ${noun} missing work. ${people[0].name} has the most, with ${people[0].num}.`;
    }
    const behind = people.filter(({ place }) => place < 0).length;
    return behind === 0
      ? "Nobody is behind on credits for their grade."
      : `${behind}${behind === people.length && result.left ? " or more" : ""} ${behind === 1 ? "student is" : "students are"} behind on credits for their grade.`;
  }
  if (cats.length === 0) return "";

  if (options.kind === "slope") {
    const changes = series.flatMap(({ label }, s) => {
      const [before, after] = [cells[s][0]?.value, cells[s][1]?.value];
      return before == null || after == null
        ? []
        : [{ label, change: after - before }];
    });
    if (changes.length === 0) return "";
    const up = changes.filter(({ change }) => change > 0).length;
    const best = changes.toSorted((a, b) => b.change - a.change)[0];
    return `${up} of ${changes.length} ${changes.length === 1 ? "line" : "lines"} went up. ${best.label} changed the most for the better: ${best.change >= 0 ? "+" : "−"}${points(best.change, false)}.`;
  }

  if (id === "moves") {
    const total = (key: string) => {
      const row = series.findIndex((item) => item.key === key);
      const sum = (cells[row] ?? []).reduce((all, { num }) => all + num, 0);
      return sum.toLocaleString("en-US");
    };
    return `${total("Joined")} joined after school began, and ${total("Left")} left.`;
  }

  const isTimed = ["week", "month", "year"].includes(options.by);
  if (result.forecast && series.length === 1) {
    const [now, next] = [cells[0].at(-2)?.value, cells[0].at(-1)?.value];
    if (now != null && next != null) {
      return `Next year's forecast is ${show(next)} students, ${next === now ? "the same as" : `${points(next - now, false)} ${next > now ? "more" : "fewer"} than`} this year.`;
    }
  }
  if (isTimed && options.kind !== "stacked" && options.kind !== "heatmap") {
    const row = cells[0];
    const last = row.findLastIndex(({ value }) => value !== null);
    if (last < 0) return "";
    const value = row[last].value!;
    const words = `${series.length > 1 ? `${series[0].label}: ` : ""}${show(value)} ${unit} in ${cats[last].label.replace("Week", "week")}.`;
    if (options.split === "year" && cells[1]?.[last]?.value != null) {
      const change = value - cells[1][last].value!;
      return Math.abs(change) < 0.05
        ? `${words} That's the same as last year.`
        : `${words} That's ${points(change, isPercent)} ${change > 0 ? "higher" : "lower"} than at the same time last year${judge(change)}.`;
    }
    return words;
  }

  const spots = cells.flatMap((row, s) =>
    row.flatMap(({ value }, c) => (value === null ? [] : [{ s, c, value }])),
  );
  if (spots.length === 0) return "";
  if (measure === "share") {
    // The better half of the levels, across everyone shown.
    const good = cells
      .slice(-2)
      .flat()
      .reduce((sum, { num }) => sum + num, 0);
    const all = cells.flat().reduce((sum, { num }) => sum + num, 0);
    return all > 0
      ? `Altogether, ${((good / all) * 100).toFixed(0)}% are in the top two levels.`
      : "";
  }
  const name = ({ s, c }: { s: number; c: number }) =>
    series.length > 1 ? `${cats[c].label}, ${series[s].label}` : cats[c].label;
  const sorted = spots.toSorted((a, b) => b.value - a.value);
  const [most, least] = [sorted[0], sorted.at(-1)!];
  if (most.value === least.value) {
    return spots.length === 1
      ? `${name(most)}: ${show(most.value)} ${unit}.`
      : `They're all the same: ${show(most.value)} ${unit}.`;
  }
  return `Highest: ${name(most)}, ${show(most.value)} ${unit}. Lowest: ${name(least)}, ${show(least.value)}.`;
}
