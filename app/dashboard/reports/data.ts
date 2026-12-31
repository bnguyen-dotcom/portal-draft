import {
  visibleClasses,
  visibleSchools,
  visibleStudents,
} from "../../lib/access";
import { query } from "../../lib/db";
import { isFamily } from "../../lib/permissions";
import { today } from "../../lib/school-calendar";
import { can, type User } from "../../lib/session";
import {
  type Dimension,
  personal,
  type ReportId,
  reportIds,
  reportOf,
  SMALL_GROUP,
} from "./catalog";
import type { Options, StudentGroup } from "./options";
import { type Context, queryFor, studentDimensions } from "./queries";
import type { Cell, Person, Result } from "./result";

/** Reports are about groups of students, so families don't get them. */
export const canSeeReports = (user: User) =>
  !isFamily(user.group) && allowedReports(user).length > 0;

export const canSeeReport = (user: User, id: ReportId) =>
  !isFamily(user.group) &&
  reportOf(id).needs.every((permission) => can(user, permission));

export const allowedReports = (user: User) =>
  reportIds.filter((id) => canSeeReport(user, id));

/** The dimensions of a list this person may use. */
export const allowedDimensions = (user: User, list: Dimension[]) =>
  can(user, "personal")
    ? list
    : list.filter((name) => !personal.includes(name));

const groupConditions: Record<StudentGroup, string> = {
  female: "s.gender = 'F'",
  male: "s.gender = 'M'",
  english: "s.home_language = 'English'",
  other_language: "s.home_language <> 'English'",
  learner: "x.english_learner = 'learner'",
  low_income: "x.low_income",
  disability: "x.has_disability",
};

export type Choices = {
  years: string[];
  schools: { school_id: string; school_name: string }[];
};

/** The school years and schools this person can choose, newest year first. */
export async function loadChoices(user: User): Promise<Choices> {
  const params: unknown[] = [];
  const [years, schools] = await Promise.all([
    query<{ school_year: string }>(
      `SELECT DISTINCT school_year FROM public.school_days
       WHERE day <= $1::date ORDER BY 1 DESC LIMIT 8`,
      [today()],
    ),
    query<Choices["schools"][number]>(
      `SELECT s.school_id, s.school_name FROM public.schools s
       WHERE ${visibleSchools(user, "s.school_id", params)}
       ORDER BY s.school_name`,
      params,
    ),
  ]);
  return {
    years: years.rows.map(({ school_year }) => school_year),
    schools: schools.rows,
  };
}

/**
 * Changes anything this person can't choose, and fills in the year. Always use
 * what it returns, because the choices come from the address.
 */
export function settle(
  user: User,
  id: ReportId,
  options: Options,
  { years, schools }: Choices,
): Options {
  const report = reportOf(id);
  const isKnown = schools.some(({ school_id }) => school_id === options.school);
  const seesPersonal = can(user, "personal");
  const by = allowedDimensions(user, report.by);
  const split = allowedDimensions(user, report.split);
  return {
    ...options,
    year: years.includes(options.year) ? options.year : (years[0] ?? ""),
    school: isKnown ? options.school : "",
    group: seesPersonal ? options.group : "",
    by: by.includes(options.by as Dimension) ? options.by : (by[0] ?? ""),
    split: split.includes(options.split as Dimension) ? options.split : "none",
    // Terms have to match to compare a year that isn't over with one that is.
    term:
      options.term ||
      (options.split === "year" && report.usesTerm ? "fall" : ""),
    // Teachers' groups are their own students, who they already know.
    small: options.small || (user.scope.type === "classes" ? "yes" : "no"),
  };
}

/** Whose students a report covers, to say at the top of it. */
export function whoIsIn(
  { scope }: User,
  { school }: Options,
  { schools }: Choices,
) {
  const name = (schools.length === 1 ? schools : [])
    .concat(schools.filter(({ school_id }) => school_id === school))
    .at(-1)?.school_name;
  if (scope.type === "classes") {
    return name ? `Your students at ${name}` : "Your students";
  }
  return name ?? (scope.type === "all" ? "All schools" : "All your schools");
}

/**
 * Starts a query about the students the filters leave, in `pop`. The report's
 * own query, `base`, is left out for `onlyStudents`.
 */
function prepare(
  user: User,
  id: ReportId,
  options: Options,
  years: string[],
  onlyStudents = false,
) {
  const params: unknown[] = [];
  const addTo = (list: unknown[]) => (value: unknown) => {
    list.push(value);
    return `$${list.length}`;
  };
  const add = addTo(params);
  // Postgres refuses values that a query doesn't use.
  const own = onlyStudents ? [] : params;
  const { year, school, grade, group } = options;
  const lastYear = years[years.indexOf(year) + 1] ?? "";
  const { scope } = user;
  const context: Context = {
    options,
    year,
    lastYear,
    day: today(),
    add: addTo(own),
    ownTeachers: scope.type === "classes" ? scope.teacherIds : null,
    seesSchool: (column) => visibleSchools(user, column, own),
    seesClass: (table) => visibleClasses(user, table, own),
  };
  const report = queryFor(id, context);
  const isPopYear =
    report.years === "all"
      ? `e.school_year <= ${add(year)}`
      : `e.school_year = ANY (${add(report.years)}::text[])`;
  const pop = `pop AS MATERIALIZED (
    SELECT e.student_uuid, e.district_id, e.school_id, sc.school_name,
      e.school_year, e.grade_level, e.entry_date, e.exit_date, e.exit_reason,
      e.exit_date IS NULL OR e.exit_reason = 'Completed school year'
        AS is_enrolled,
      s.gender, s.home_language, x.ethnicity, x.english_learner,
      x.reclassified_on, x.low_income, x.has_disability
    FROM public.enrollments e
    JOIN public.students s ON s.id = e.student_uuid
    JOIN public.schools sc ON sc.school_id = e.school_id
    LEFT JOIN public.student_details x ON x.student_uuid = e.student_uuid
    WHERE ${isPopYear}
      ${school ? `AND e.school_id = ${add(school)}` : ""}
      ${grade ? `AND e.grade_level = ${add(grade)}` : ""}
      ${group ? `AND ${groupConditions[group as StudentGroup]}` : ""}
      AND ${visibleStudents(user, "s.id", params)}
      ${scope.type === "schools" ? `AND ${visibleSchools(user, "e.school_id", params)}` : ""}
  )`;
  return { params, add, report, pop, lastYear };
}

const grades = ["K", ...Array.from({ length: 12 }, (_, i) => String(i + 1))];
const months = [
  "07",
  "08",
  "09",
  "10",
  "11",
  "12",
  "01",
  "02",
  "03",
  "04",
  "05",
  "06",
];
const monthNames = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
const levels: Partial<Record<ReportId, string[]>> = {
  caaspp: ["Not met", "Nearly met", "Met", "Exceeded"],
  elpac: [
    "Level 1: beginning",
    "Level 2: somewhat",
    "Level 3: moderate",
    "Level 4: well developed",
  ],
};

export function labelOf(name: string, key: string) {
  if (name === "grade") return key === "K" ? "Kindergarten" : `Grade ${key}`;
  if (name === "week") return `Week ${key}`;
  if (name === "month") return monthNames[Number(key) - 1] ?? key;
  if (name === "weekday") return weekdays[Number(key) - 1] ?? key;
  if (name === "period" && /^\d+$/.test(key)) return `Period ${key}`;
  if (name === "gpa") {
    return key === "3.5"
      ? "3.5–4.0"
      : `${key}–${(Number(key) + 0.4).toFixed(1)}`;
  }
  return key;
}

/** Puts keys in their natural order, or returns null if they have none. */
function naturalOrder(name: string, keys: string[]) {
  const by = (place: (key: string) => number) =>
    keys.toSorted((a, b) => place(a) - place(b));
  if (name === "grade") return by((key) => grades.indexOf(key));
  if (name === "month") return by((key) => months.indexOf(key));
  if (["week", "weekday", "period", "gpa"].includes(name)) {
    return by((key) => Number(key) || 99);
  }
  return name === "year" ? keys.toSorted() : null;
}

/** What the bars and their parts are, for reports that have only one way. */
function namesFor(id: ReportId, { by, split }: Options) {
  if (id === "gpa") return { cat: "gpa", ser: split };
  if (id === "absence-heat") return { cat: "weekday", ser: "period" };
  if (id === "growth") return { cat: "year", ser: split };
  if (id === "interventions") return { cat: "phase", ser: "part" };
  if (id === "caaspp" || id === "elpac") return { cat: by, ser: "level" };
  const hasParts = reportOf(id).hasParts && split === "none";
  return { cat: by || "part", ser: hasParts ? "part" : split };
}

const MAX_BARS = 25;
const MAX_SERIES = 8;

type Row = {
  cat: string;
  ser: string;
  num: number;
  den: number | null;
  size: number;
};

/** Runs a report. Check canSeeReport, and settle the options, first. */
export async function runReport(
  user: User,
  id: ReportId,
  options: Options,
  years: string[],
): Promise<Result> {
  const { measure, kinds, isOpen } = reportOf(id);
  const empty: Result = { cats: [], series: [], cells: [], hidden: 0, left: 0 };
  if (!options.year) return empty;
  const { params, report, pop, lastYear } = prepare(user, id, options, years);
  if (kinds.includes("people")) {
    const { rows } = await query<Person & { total: number }>(
      `WITH ${pop}, base AS (${report.sql})
       SELECT s.id, s.last_name || ', ' || s.first_name AS name,
         p.grade_level AS grade, p.school_name AS school,
         b.num::float8 AS num, b.den::float8 AS den,
         b.place::float8 AS place, count(*) OVER ()::int AS total
       FROM (SELECT DISTINCT * FROM base) b
       JOIN (
         SELECT DISTINCT ON (student_uuid) student_uuid, grade_level,
           school_name
         FROM pop ORDER BY student_uuid, entry_date DESC
       ) p USING (student_uuid)
       JOIN public.students s ON s.id = b.student_uuid
       ORDER BY b.place, s.last_name, s.first_name, s.id LIMIT 200`,
      params,
    );
    return {
      ...empty,
      people: rows.map(({ id, name, grade, school, num, den, place }) => ({
        id,
        name,
        grade,
        school,
        num,
        den,
        place,
      })),
      left: (rows[0]?.total ?? 0) - rows.length,
    };
  }

  const { cat, ser } = namesFor(id, options);
  const serColumn = options.split === "none" && ser === "none" ? "''" : "ser";
  // Totals are small if the group they're about is small, not the total. For
  // enrollment, the total is the group.
  const isTotal =
    measure === "total" && !report.isGrouped && !isOpen && id !== "enrollment";
  const about = (name: string) => studentDimensions[name as Dimension];
  const [{ rows }, sizes] = await Promise.all([
    query<Row>(
      `WITH ${pop}, base AS (${report.sql})
       SELECT cat, ${serColumn} AS ser, sum(num)::float8 AS num,
         sum(den)::float8 AS den,
         ${report.isGrouped ? "sum(size)" : "count(DISTINCT student_uuid)"}::int
           AS size
       FROM base WHERE cat IS NOT NULL GROUP BY 1, 2`,
      params,
    ),
    isTotal
      ? countGroups(
          user,
          id,
          options,
          years,
          about(cat) || "''",
          about(ser) || "''",
        )
      : null,
  ]);

  const parts = Map.groupBy(rows, (row) => row.cat);
  /** How many students a number is about, to know if it has to be hidden. */
  const sizeOf = (row: Row) => {
    if (isOpen) return Infinity;
    if (sizes) {
      const key = `${about(cat) ? row.cat : ""}|${about(ser) ? row.ser : ""}`;
      return sizes.get(key) ?? 0;
    }
    if (measure !== "share") return row.size;
    return parts.get(row.cat)!.reduce((sum, { size }) => sum + size, 0);
  };
  const cellFor = (row: Row): Cell => {
    if (options.small !== "yes" && sizeOf(row) <= SMALL_GROUP) {
      return { value: null, num: 0, den: null, isHidden: true };
    }
    const { num, den } = row;
    const whole =
      measure === "share"
        ? parts.get(row.cat)!.reduce((sum, item) => sum + item.num, 0)
        : den;
    const value =
      measure === "total"
        ? num
        : whole
          ? (num / whole) * (measure === "average" ? 1 : 100)
          : null;
    return { value, num, den: whole, isHidden: false };
  };
  const cells = new Map(
    rows.map((row) => [`${row.cat}|${row.ser}`, cellFor(row)]),
  );
  const allCats = [...new Set(rows.map((row) => row.cat))].sort();
  const allSeries = [...new Set(rows.map((row) => row.ser))].sort();
  const bySize = (keys: string[], other: string[], isCat: boolean) => {
    const sum = (key: string) =>
      other.reduce((total, item) => {
        const cell = cells.get(isCat ? `${key}|${item}` : `${item}|${key}`);
        return total + (cell?.value ?? 0);
      }, 0);
    return keys.toSorted((a, b) => sum(b) - sum(a));
  };
  const fixed: Record<string, string[]> = {
    phase: ["Before", "After"],
    level: ["1", "2", "3", "4"],
  };
  const order = (
    name: string,
    keys: string[],
    other: string[],
    isCat: boolean,
  ) =>
    fixed[name]?.filter((key) => keys.includes(key)) ??
    naturalOrder(name, keys) ??
    // Two parts of a whole keep one order, so colors don't swap.
    (isCat || keys.length > 3 ? bySize(keys, other, isCat) : keys);
  let catKeys = order(cat, allCats, allSeries, true);
  let serKeys = order(ser, allSeries, allCats, false);
  // This year goes first, because the first color stands out most.
  if (ser === "year") serKeys = serKeys.toReversed();
  if (id === "graduation") {
    serKeys = ["Graduated", "On track in grade 11", "Dropped out"].filter(
      (key) => serKeys.includes(key),
    );
  }
  if (id === "seats")
    serKeys = ["Taken", "Open"].filter((key) => serKeys.includes(key));
  const isRanked = !naturalOrder(cat, []) && !fixed[cat];
  const left = isRanked ? Math.max(0, catKeys.length - MAX_BARS) : 0;
  if (left > 0) catKeys = catKeys.slice(0, MAX_BARS);
  const leftSeries = Math.max(0, serKeys.length - MAX_SERIES);
  serKeys = serKeys.slice(0, MAX_SERIES);

  const blank: Cell = {
    value: measure === "total" ? 0 : null,
    num: 0,
    den: null,
    isHidden: false,
  };
  const result: Result = {
    cats: catKeys.map((key) => ({ key, label: labelOf(cat, key) })),
    series: serKeys.map((key) => ({
      key,
      label:
        levels[id]?.[Number(key) - 1] ??
        (key === "" ? "All students" : labelOf(ser, key)),
    })),
    cells: serKeys.map((row) =>
      catKeys.map((column) => {
        const cell = cells.get(`${column}|${row}`);
        // A year that isn't over has no numbers yet for its last months.
        const isAhead = !cell && ["week", "month"].includes(cat);
        return cell ?? { ...blank, ...(isAhead && { value: null }) };
      }),
    ),
    hidden: [...cells.values()].filter(({ isHidden }) => isHidden).length,
    left,
    leftSeries,
    lastYear: options.split === "year" ? lastYear : undefined,
  };
  return id === "enrollment"
    ? withForecast(result, user, options, years, ser)
    : result;
}

/** How many students are in each group, by "cat|ser". */
async function countGroups(
  user: User,
  id: ReportId,
  options: Options,
  years: string[],
  cat: string,
  ser: string,
) {
  const { params, pop } = prepare(user, id, options, years, true);
  const { rows } = await query<{ cat: string; ser: string; size: number }>(
    `WITH ${pop}
     SELECT ${cat} AS cat, ${ser} AS ser, count(DISTINCT student_uuid)::int AS size
     FROM pop p GROUP BY 1, 2`,
    params,
  );
  return new Map(rows.map((row) => [`${row.cat}|${row.ser}`, row.size]));
}

/** Adds next year: everyone moves up, and each school's first grade refills. */
async function withForecast(
  result: Result,
  user: User,
  options: Options,
  years: string[],
  ser: string,
): Promise<Result> {
  // Only the newest year can say what comes next.
  if (options.year !== years[0] || result.cats.length === 0) return result;
  const { params, add, pop } = prepare(
    user,
    "enrollment",
    { ...options, grade: "" },
    years,
    true,
  );
  const { rows } = await query<{
    school: string;
    grade: string;
    students: number;
    low: string;
    high: string;
  }>(
    `WITH ${pop}
     SELECT p.school_name AS school, p.grade_level AS grade,
       sc.lowest_grade AS low, sc.highest_grade AS high,
       count(*)::int AS students
     FROM pop p JOIN public.schools sc USING (school_id)
     WHERE p.is_enrolled AND p.school_year = ${add(options.year)}
     GROUP BY 1, 2, 3, 4`,
    params,
  );
  const totals = new Map<string, number>();
  const count = (school: string, grade: string, students: number) => {
    if (options.grade && options.grade !== grade) return;
    const key = ser === "school" ? school : ser === "grade" ? grade : "";
    totals.set(key, (totals.get(key) ?? 0) + students);
  };
  for (const { school, grade, students, low, high } of rows) {
    if (grade === low) count(school, grade, students);
    if (grade !== high) {
      count(school, grades[grades.indexOf(grade) + 1], students);
    }
  }
  const start = Number(options.year.slice(5));
  const next = `${start}-${start + 1}`;
  return {
    ...result,
    cats: [...result.cats, { key: next, label: `${next} forecast` }],
    cells: result.cells.map((row, index) => {
      const value = totals.get(result.series[index].key) ?? 0;
      const isHidden = options.small !== "yes" && value <= SMALL_GROUP;
      return [
        ...row,
        { value: isHidden ? null : value, num: 0, den: null, isHidden },
      ];
    }),
    forecast: true,
  };
}

/** The students behind one part of a chart, or null if it can't be shown. */
export async function loadBehind(
  user: User,
  id: ReportId,
  options: Options,
  years: string[],
  cat: string,
  ser: string,
): Promise<Person[] | null> {
  const { behind } = reportOf(id);
  if (behind === "none") return null;
  // Runs the report again, so nobody can ask for a group that's hidden.
  const result = await runReport(user, id, options, years);
  const column = result.cats.findIndex((item) => item.key === cat);
  const row = result.series.findIndex((item) => item.key === ser);
  const cell = result.cells[row]?.[column];
  if (!cell || cell.isHidden) return null;

  const { params, add, report, pop } = prepare(user, id, options, years);
  const { rows } = await query<Person>(
    `WITH ${pop}, base AS (${report.sql})
     SELECT s.id, s.last_name || ', ' || s.first_name AS name,
       max(p.grade_level) AS grade, max(p.school_name) AS school,
       b.num::float8 AS num, b.den::float8 AS den, 0 AS place
     FROM (
       SELECT student_uuid, sum(num) AS num, sum(den) AS den FROM base
       WHERE cat = ${add(cat)} ${ser ? `AND ser = ${add(ser)}` : ""}
       GROUP BY 1
     ) b JOIN pop p USING (student_uuid)
     JOIN public.students s ON s.id = b.student_uuid
     WHERE ${behind === "lowest" ? "b.num < b.den" : "b.num > 0"}
     GROUP BY s.id, b.num, b.den
     ORDER BY ${behind === "lowest" ? "b.num / nullif(b.den, 0)" : "b.num DESC"},
       s.last_name, s.first_name, s.id
     LIMIT 200`,
    params,
  );
  return rows;
}
