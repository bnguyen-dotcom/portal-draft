// Used in the browser too, so this can't import anything about the session.
import type { Permission } from "../../lib/permissions";

export const categories = {
  attendance: "Attendance",
  grades: "Grades and progress",
  testing: "Testing",
  college: "Graduation and college",
  support: "Behavior and support",
  operations: "Enrollment and operations",
} as const;
export type Category = keyof typeof categories;

/** What a chart can be split up by. The first few are about a student. */
export const dimensions = {
  school: "School",
  grade: "Grade",
  gender: "Gender",
  ethnicity: "Race and ethnicity",
  language: "Home language",
  learner: "English learners",
  income: "Family income",
  disability: "Disability",
  year: "School year",
  week: "Week",
  month: "Month",
  weekday: "Weekday",
  period: "Period",
  course: "Course",
  subject: "Subject",
  class: "Class",
  teacher: "Teacher",
  place: "Place",
  item: "Item",
} as const;
export type Dimension = keyof typeof dimensions;

/** Splitting by these says something personal about the students. */
export const personal: Dimension[] = [
  "gender",
  "ethnicity",
  "language",
  "learner",
  "income",
  "disability",
];
const about: Dimension[] = ["school", "grade", ...personal];

export const chartKinds = {
  bars: "Bars",
  columns: "Columns",
  line: "Line",
  stacked: "Stacked bars",
  heatmap: "Heat map",
  slope: "Before and after",
  flow: "Flow",
  people: "Progress bars",
} as const;
export type ChartKind = keyof typeof chartKinds;

/**
 * How a group's number is worked out: a percent, an average, a total, or each
 * part's share of its bar.
 */
export type Measure = "percent" | "average" | "total" | "share";

export type Report = {
  title: string;
  /** The question it answers. */
  question: string;
  /** How to read it, for people who don't often read charts. */
  help: string;
  category: Category;
  needs: Permission[];
  measure: Measure;
  /** What the number is, such as "of days attended". */
  unit: string;
  /** Whether a higher number is good news, if either is. */
  good?: "up" | "down";
  kinds: ChartKind[];
  /** What the bars can be. Empty when they're always the same thing. */
  by: Dimension[];
  /** What it can be compared across. "year" is this year against last year. */
  split: Dimension[];
  /** Always splits into its own parts, such as test levels. */
  hasParts?: boolean;
  /** What it's compared across to begin with. */
  usualSplit?: Dimension;
  /** It's about one grade, or about classes instead of students. */
  hides?: "grade" | "grade and group";
  /** A choice only this report has. */
  pick?: { label: string; values: Record<string, string> };
  usesTerm?: boolean;
  /** The students a click lists: the counted ones, or the lowest. */
  behind: "counted" | "lowest" | "none";
  /** Only high school students have it. */
  highOnly?: boolean;
  /** Its numbers aren't about small groups of students, such as class sizes. */
  isOpen?: boolean;
};

const attendance: Permission[] = ["students", "attendance"];
const grades: Permission[] = ["students", "grades"];
const behavior: Permission[] = ["students", "behavior"];

export const reports = {
  "attendance-rate": {
    title: "Attendance rate over time",
    question: "Are students coming to school, and is it getting better?",
    help: "Each point is the share of school days students attended. Higher is better. A dip often lines up with a holiday or an illness going around.",
    category: "attendance",
    needs: attendance,
    measure: "percent",
    unit: "of days attended",
    good: "up",
    kinds: ["line", "columns"],
    by: ["week", "month"],
    split: ["year", ...about],
    usualSplit: "year",
    behind: "lowest",
  },
  chronic: {
    title: "Chronic absence",
    question: "Which students have missed 10% or more of their days?",
    help: "Each bar is the share of students who missed at least 1 day in 10. California counts them as chronically absent. Lower is better.",
    category: "attendance",
    needs: attendance,
    measure: "percent",
    unit: "of students chronically absent",
    good: "down",
    kinds: ["bars", "columns"],
    by: about,
    split: ["year", ...about],
    behind: "counted",
  },
  "absence-heat": {
    title: "Absences by weekday and period",
    question: "When in the week do students miss the most class?",
    help: "Each square is a period on a weekday. The darker it is, the more class was missed then. Middle and high school only.",
    category: "attendance",
    needs: attendance,
    measure: "percent",
    unit: "of class time missed",
    good: "down",
    kinds: ["heatmap"],
    by: [],
    split: [],
    hasParts: true,
    behind: "counted",
  },
  tardies: {
    title: "Tardies and period cuts",
    question: "Which periods do students come late to, or skip?",
    help: "Each bar counts the times students missed part of a day, by the periods they missed. Middle and high school only.",
    category: "attendance",
    needs: attendance,
    measure: "total",
    unit: "times",
    good: "down",
    kinds: ["columns", "bars", "stacked"],
    by: ["period", "weekday", ...about],
    split: ["year", ...about],
    hasParts: true,
    behind: "counted",
  },
  ada: {
    title: "Average daily attendance (ADA)",
    question: "How many students attend on a usual day?",
    help: "The average number of students in school each day. California bases school funding on it, so more is better. Last year only includes students who are still in this system.",
    category: "attendance",
    needs: attendance,
    measure: "total",
    unit: "students a day",
    good: "up",
    kinds: ["line", "columns"],
    by: ["month"],
    split: ["year", "school", "grade"],
    usualSplit: "year",
    behind: "none",
  },
  "df-rates": {
    title: "D and F rates",
    question: "Where are students not passing?",
    help: "Each bar is the share of grades that were a D or an F. Lower is better. Classes graded 1 to 4 aren't included.",
    category: "grades",
    needs: grades,
    measure: "percent",
    unit: "of grades are D or F",
    good: "down",
    kinds: ["bars", "columns"],
    by: ["course", "class", "teacher", ...about],
    split: ["year", ...about],
    usesTerm: true,
    behind: "counted",
  },
  gpa: {
    title: "GPA spread",
    question: "How are high school students doing overall?",
    help: "Each column counts the students whose GPA falls in that range. Columns bunched to the right are good news.",
    category: "grades",
    needs: grades,
    measure: "total",
    unit: "students",
    kinds: ["columns"],
    by: [],
    split: about,
    behind: "counted",
    highOnly: true,
  },
  missing: {
    title: "Missing assignments",
    question: "Who has the most missing work?",
    help: "Students with the most assignments marked missing come first. Click a name to open their record.",
    category: "grades",
    needs: grades,
    measure: "total",
    unit: "missing",
    good: "down",
    kinds: ["people"],
    by: [],
    split: [],
    usesTerm: true,
    behind: "none",
  },
  credits: {
    title: "Credits earned against credits needed",
    question: "Who is behind on credits for graduation?",
    help: "Each bar fills up as a student earns credits. The furthest behind for their grade come first. It assumes 24 credits to graduate, 6 a year.",
    category: "grades",
    needs: grades,
    measure: "percent",
    unit: "of credits earned",
    good: "up",
    kinds: ["people"],
    by: [],
    split: [],
    behind: "none",
    highOnly: true,
  },
  caaspp: {
    title: "State test results (CAASPP)",
    question: "How many students meet the state's standards?",
    help: "Each bar adds up to all the students tested. The blue parts met or exceeded the standard, and the red parts didn't.",
    category: "testing",
    needs: grades,
    measure: "share",
    unit: "of students",
    kinds: ["stacked"],
    by: about,
    split: [],
    hasParts: true,
    pick: { label: "Test", values: { English: "English", Math: "Math" } },
    behind: "counted",
  },
  growth: {
    title: "Growth between state tests",
    question: "Did students' scores go up from one test to the next?",
    help: "Each line is a group's average score, from the test before last to the last one. A line going up means they grew. Only students who took both count.",
    category: "testing",
    needs: grades,
    measure: "average",
    unit: "average score",
    good: "up",
    kinds: ["slope"],
    by: [],
    split: ["school", "grade", ...personal],
    pick: { label: "Test", values: { English: "English", Math: "Math" } },
    usualSplit: "school",
    behind: "none",
  },
  elpac: {
    title: "English learner progress (ELPAC)",
    question: "Are English learners moving up?",
    help: "Each bar is one year's English learners, by their level on the state's English test. More blue means more students close to fluent.",
    category: "testing",
    needs: ["students", "grades", "personal"],
    measure: "share",
    unit: "of English learners",
    kinds: ["stacked"],
    by: ["year", "school", "grade"],
    split: [],
    hasParts: true,
    behind: "counted",
  },
  reclassified: {
    title: "English learners reclassified",
    question: "How many English learners became fluent each year?",
    help: "Each point is the share of English learners who were reclassified as fluent that year. Higher is better.",
    category: "testing",
    needs: ["students", "grades", "personal"],
    measure: "percent",
    unit: "of English learners reclassified",
    good: "up",
    kinds: ["line", "columns"],
    by: ["year"],
    split: ["school"],
    behind: "counted",
  },
  graduation: {
    title: "Graduation and dropout rates",
    question: "Do students finish high school?",
    help: "Each line follows one result across graduating classes. Graduation should go up, and dropping out should go down.",
    category: "college",
    needs: grades,
    measure: "percent",
    unit: "of the class",
    kinds: ["line"],
    by: ["year"],
    split: [],
    hasParts: true,
    hides: "grade and group",
    behind: "none",
    highOnly: true,
  },
  "on-track": {
    title: "On track to graduate",
    question: "Have students earned the credits they should have by now?",
    help: "Each bar is the share of high school students with at least 6 credits for every year they've finished.",
    category: "college",
    needs: grades,
    measure: "percent",
    unit: "of students on track",
    good: "up",
    kinds: ["bars", "columns"],
    by: about,
    split: about,
    behind: "lowest",
    highOnly: true,
  },
  "a-g": {
    title: "A–G completion",
    question: "Which seniors will meet the UC and CSU course requirements?",
    help: "Each bar is the share of grade 12 students who will have every A–G course with a C or better, if they pass this year's classes.",
    category: "college",
    needs: grades,
    measure: "percent",
    unit: "of seniors on pace",
    good: "up",
    kinds: ["bars", "columns"],
    by: [...personal, "school"],
    split: ["school", ...personal],
    behind: "lowest",
    hides: "grade",
    highOnly: true,
  },
  "ap-enrollment": {
    title: "AP enrollment",
    question: "How many students take each AP class?",
    help: "Each bar counts the students in an AP course this year.",
    category: "college",
    needs: grades,
    measure: "total",
    unit: "students",
    good: "up",
    kinds: ["bars", "columns"],
    by: ["course", ...about],
    split: ["year", ...about],
    behind: "counted",
    highOnly: true,
  },
  "ap-pass": {
    title: "AP exam pass rates",
    question: "How many AP exams were passed?",
    help: "Each bar is the share of last year's exams with a score of 3 or higher.",
    category: "college",
    needs: grades,
    measure: "percent",
    unit: "of exams passed",
    good: "up",
    kinds: ["bars", "columns"],
    by: ["course", ...about],
    split: about,
    behind: "counted",
    highOnly: true,
  },
  readiness: {
    title: "FAFSA and career pathways",
    question: "Are seniors ready for what comes next?",
    help: "One bar is the share of grade 12 students who sent the FAFSA, the form for college aid. The other is the share who finished a career pathway.",
    category: "college",
    needs: grades,
    measure: "percent",
    unit: "of seniors",
    good: "up",
    kinds: ["bars", "columns"],
    by: ["item"],
    split: about,
    behind: "counted",
    hides: "grade",
    highOnly: true,
  },
  behavior: {
    title: "Referrals and suspensions",
    question: "What happens, where and when?",
    help: "Each square counts one kind of incident. The darker it is, the more there were.",
    category: "support",
    needs: behavior,
    measure: "total",
    unit: "incidents",
    good: "down",
    kinds: ["heatmap", "stacked"],
    by: ["place", "weekday", "period", "month", "school", "grade"],
    split: [],
    hasParts: true,
    pick: {
      label: "Count",
      values: {
        all: "Referrals and suspensions",
        referral: "Referrals only",
        suspension: "Suspensions only",
      },
    },
    behind: "counted",
  },
  interventions: {
    title: "Did interventions help?",
    question: "Did students do better after getting extra help?",
    help: "Each line is one kind of help. It joins the students' average attendance or grade from before to after. A line going up means they improved, though other things may have helped too.",
    category: "support",
    needs: behavior,
    measure: "average",
    unit: "average percent",
    good: "up",
    kinds: ["slope"],
    by: [],
    split: [],
    hasParts: true,
    behind: "none",
  },
  caseload: {
    title: "Counselor caseloads",
    question: "How many students does each counselor have?",
    help: "Each bar counts one counselor's students. The American School Counselor Association suggests 250 or fewer.",
    category: "support",
    needs: ["students"],
    measure: "total",
    unit: "students",
    kinds: ["bars", "columns", "stacked"],
    by: ["item"],
    split: ["grade", "school"],
    behind: "counted",
  },
  enrollment: {
    title: "Enrollment and next year's forecast",
    question: "How many students are there, and how many should we plan for?",
    help: "The last point is a forecast. It moves every student up a grade and assumes the first grade of each school stays the same size. Past years only include students who are still in this system.",
    category: "operations",
    needs: ["students"],
    measure: "total",
    unit: "students",
    kinds: ["line", "columns"],
    by: ["year"],
    split: ["school", "grade"],
    behind: "counted",
  },
  moves: {
    title: "Students moving in and out",
    question: "Where do students go, and when do new ones arrive?",
    help: "Students who joined after school began come in from the left. Students who left go out to the right, by reason. A thicker band is more students.",
    category: "operations",
    needs: ["students"],
    measure: "total",
    unit: "students",
    kinds: ["flow", "bars"],
    by: [],
    split: [],
    hasParts: true,
    behind: "counted",
  },
  "class-size": {
    title: "Average class size",
    question: "Which classes are the fullest?",
    help: "Each bar is the average number of students in a class.",
    category: "operations",
    needs: grades,
    measure: "average",
    unit: "students in a class",
    kinds: ["bars", "columns"],
    by: ["course", "class", "teacher", "period", "school"],
    split: ["school", "year"],
    behind: "none",
    isOpen: true,
  },
  seats: {
    title: "Open seats",
    question: "Where is there still room?",
    help: "Each bar is a course's seats, taken and open. Only classes with a seat limit count. You can set limits in Schedules.",
    category: "operations",
    needs: grades,
    measure: "total",
    unit: "seats",
    kinds: ["stacked", "bars"],
    by: ["course", "class", "period", "school"],
    split: [],
    hasParts: true,
    hides: "grade and group",
    behind: "none",
    isOpen: true,
  },
  requests: {
    title: "Unmet course requests",
    question: "Which courses did students ask for and not get?",
    help: "Each bar counts the students who asked for a course and aren't in it. A long bar may mean another class is needed.",
    category: "operations",
    needs: grades,
    measure: "total",
    unit: "students",
    good: "down",
    kinds: ["bars", "columns"],
    by: ["course", "school", "grade"],
    split: ["school", "grade"],
    behind: "counted",
  },
} satisfies Record<string, Report>;
export type ReportId = keyof typeof reports;

export const isReportId = (value: unknown): value is ReportId =>
  typeof value === "string" && Object.hasOwn(reports, value);
export const reportOf = (id: ReportId): Report => reports[id];
export const reportIds = Object.keys(reports) as ReportId[];

/** Dashboards to begin with, for each kind of work. */
export const starters = {
  teacher: {
    label: "Teacher",
    hint: "Missing work, grades and absences in your classes",
    reports: ["missing", "df-rates", "attendance-rate", "absence-heat"],
  },
  counselor: {
    label: "Counselor",
    hint: "Credits, A–G and students falling behind",
    reports: ["credits", "a-g", "on-track", "missing", "caseload", "readiness"],
  },
  principal: {
    label: "Principal",
    hint: "Attendance, D and F rates, and behavior",
    reports: ["attendance-rate", "chronic", "df-rates", "behavior"],
  },
  district: {
    label: "District",
    hint: "ADA, enrollment and state measures",
    reports: ["ada", "enrollment", "chronic", "caaspp", "graduation", "elpac"],
  },
} satisfies Record<
  string,
  { label: string; hint: string; reports: ReportId[] }
>;
export type Starter = keyof typeof starters;
export const isStarter = (value: unknown): value is Starter =>
  typeof value === "string" && Object.hasOwn(starters, value);

/** Groups of 10 or fewer students are hidden, as in California's reports. */
export const SMALL_GROUP = 10;
