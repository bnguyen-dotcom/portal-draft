import {
  type ChartKind,
  type Dimension,
  dimensions,
  type ReportId,
  reportOf,
} from "./catalog";

/** Which students count, one group at a time. */
export const studentGroups = {
  female: "Girls",
  male: "Boys",
  english: "Speak English at home",
  other_language: "Speak another language at home",
  learner: "English learners",
  low_income: "Low-income families",
  disability: "Students with disabilities",
} as const;
export type StudentGroup = keyof typeof studentGroups;

export const terms = { fall: "Fall", spring: "Spring" } as const;

/** Colors for a chart with one series, by their place in the palette. */
export const chartColors = [
  "Blue",
  "Orange",
  "Aqua",
  "Yellow",
  "Pink",
  "Green",
  "Violet",
  "Red",
];

/** Everything a person can choose for a report. "" means all of them. */
export type Options = {
  year: string;
  school: string;
  grade: string;
  term: string;
  group: string;
  by: string;
  split: string;
  kind: string;
  pick: string;
  color: string;
  /** "yes" shows groups of 10 or fewer students as well. */
  small: string;
  /** "no" leaves the numbers off the chart. */
  labels: string;
};
export const optionNames = [
  "year",
  "school",
  "grade",
  "term",
  "group",
  "by",
  "split",
  "kind",
  "pick",
  "color",
  "small",
  "labels",
] as const satisfies (keyof Options)[];

const grades = ["K", ...Array.from({ length: 12 }, (_, i) => String(i + 1))];
const has = (list: object, value: string) => Object.hasOwn(list, value);

/** Reads choices from an address or a saved report, dropping any that aren't valid. */
export function readOptions(
  id: ReportId,
  values: Record<string, unknown>,
): Options {
  const report = reportOf(id);
  const text = (name: keyof Options) => {
    const value = values[name];
    return typeof value === "string" ? value.slice(0, 40) : "";
  };
  const keep = (name: keyof Options, isValid: (value: string) => boolean) =>
    isValid(text(name)) ? text(name) : "";
  const kind = keep("kind", (value) =>
    report.kinds.includes(value as ChartKind),
  );
  const by = keep("by", (value) => report.by.includes(value as Dimension));
  // Without a choice it's the report's own; "none" is a choice too.
  const asked = keep(
    "split",
    (value) => value === "none" || report.split.includes(value as Dimension),
  );
  const split = asked || (report.usualSplit ?? "none");
  const chosenBy = by || report.by[0] || "";
  return {
    year: keep("year", (value) => /^\d{4}-\d{4}$/.test(value)),
    school: text("school"),
    grade: report.hides ? "" : keep("grade", (value) => grades.includes(value)),
    term: report.usesTerm ? keep("term", (value) => has(terms, value)) : "",
    group:
      report.hides === "grade and group"
        ? ""
        : keep("group", (value) => has(studentGroups, value)),
    by: chosenBy,
    split: split === chosenBy ? "none" : split,
    kind: kind || report.kinds[0],
    pick: report.pick
      ? keep("pick", (value) => has(report.pick!.values, value)) ||
        Object.keys(report.pick.values)[0]
      : "",
    color: keep("color", (value) => /^[0-7]$/.test(value)) || "0",
    small: keep("small", (value) => value === "yes" || value === "no"),
    labels: keep("labels", (value) => value === "no"),
  };
}

/** The choices as an address, leaving out the ones that are the usual. */
export function optionsQuery(id: ReportId, options: Options) {
  const usual = readOptions(id, {});
  const params = new URLSearchParams();
  for (const name of optionNames) {
    if (options[name] !== usual[name]) params.set(name, options[name]);
  }
  return params.toString();
}

export const dimensionLabel = (name: string) =>
  has(dimensions, name) ? dimensions[name as Dimension] : "";

/** What a report covers, such as "2026-2027 · Fall · Grade 9". */
export function describeOptions(id: ReportId, options: Options, whose: string) {
  const { pick } = reportOf(id);
  const { grade, group, term } = options;
  return [
    options.year,
    whose,
    term && terms[term as keyof typeof terms],
    grade && (grade === "K" ? "Kindergarten" : `Grade ${grade}`),
    group && studentGroups[group as StudentGroup],
    pick && `${pick.label}: ${pick.values[options.pick]}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
