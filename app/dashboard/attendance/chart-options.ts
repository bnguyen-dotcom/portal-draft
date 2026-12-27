/** What the chart builder offers. Used by both the browser and the server. */

export const groupings = {
  day: "Day",
  week: "Week",
  month: "Month",
  year: "School year",
  weekday: "Day of the week",
  grade: "Grade",
  school: "School",
  teacher: "Teacher",
  reason: "Reason",
} as const;
export type Grouping = keyof typeof groupings;

export const isGrouping = (value: unknown): value is Grouping =>
  typeof value === "string" && Object.hasOwn(groupings, value);

/** Groupings that run along a calendar, so points can be joined by a line. */
export const isTimeline = (grouping: Grouping) =>
  ["day", "week", "month", "year"].includes(grouping);

/** Groupings with no order of their own, so they can be sorted by value. */
export const isSortable = (grouping: Grouping) =>
  ["school", "teacher", "reason"].includes(grouping);

export const grades = [
  "K", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12",
];
export const gradeLabel = (grade: string) =>
  grade === "K" ? "Kindergarten" : `Grade ${grade}`;

/** Which attendance to load. Empty strings mean "all". */
export type ChartQuery = {
  districtId: string;
  groupBy: Grouping;
  from: string;
  to: string;
  schoolId: string;
  grade: string;
  teacherId: string;
};

export type ChartRow = {
  key: string;
  /** Short name for the axis. */
  label: string;
  /** Full name for the tooltip and table. */
  title: string;
  /** School days students were enrolled. Zero when grouped by reason. */
  expected: number;
  excused: number;
  unexcused: number;
  out_suspension: number;
  study_no_credit: number;
  /** Students counted, or null when grouped by time or reason. */
  students: number | null;
  chronic: number | null;
};

export type ChartResult =
  | { groupBy: Grouping; rows: ChartRow[] }
  | { error: string };

const absent = (row: ChartRow) =>
  row.excused + row.unexcused + row.out_suspension + row.study_no_credit;

type Measure = {
  label: string;
  isRate: boolean;
  part: (row: ChartRow) => number;
  whole: (row: ChartRow) => number;
  unit: string;
};
const days = (row: ChartRow) => row.expected;

export const measures = {
  attendance: { label: "Attendance rate", isRate: true, part: (row) => row.expected - absent(row), whole: days, unit: "days attended" },
  absence: { label: "Absence rate", isRate: true, part: absent, whole: days, unit: "days absent" },
  excused: { label: "Excused absence rate", isRate: true, part: (row) => row.excused, whole: days, unit: "days excused" },
  unexcused: { label: "Unexcused absence rate", isRate: true, part: (row) => row.unexcused, whole: days, unit: "days unexcused" },
  days: { label: "Days absent", isRate: false, part: absent, whole: days, unit: "days absent" },
  chronic: { label: "Chronically absent students", isRate: true, part: (row) => row.chronic ?? 0, whole: (row) => row.students ?? 0, unit: "students absent 10% or more" },
} satisfies Record<string, Measure>;
export type MeasureName = keyof typeof measures;

export function measuresFor(grouping: Grouping): MeasureName[] {
  if (grouping === "reason") return ["days"];
  const names = Object.keys(measures) as MeasureName[];
  return ["grade", "school", "teacher"].includes(grouping)
    ? names
    : names.filter((name) => name !== "chronic");
}

export const chartTypes = {
  line: "Line",
  area: "Area",
  columns: "Columns",
  bars: "Bars",
  dots: "Dots",
} as const;
export type ChartType = keyof typeof chartTypes;

export const chartTypesFor = (grouping: Grouping): ChartType[] =>
  isTimeline(grouping)
    ? ["line", "area", "columns", "dots"]
    : ["bars", "columns", "dots"];
