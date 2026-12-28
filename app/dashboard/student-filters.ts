import { visibleSchools } from "../lib/access";
import { query } from "../lib/db";
import { can, type User } from "../lib/session";

/** The student list's filters. Each name is also its name in the URL. */
export const filterLabels = {
  school: "School",
  grade: "Grade",
  status: "Status",
  gender: "Gender",
  language: "Home language",
} as const;

export type FilterName = keyof typeof filterLabels;
export type Filters = Partial<Record<FilterName, string>>;
export type FilterOptions = Record<
  FilterName,
  { value: string; label: string }[]
>;

export const filterNames = Object.keys(filterLabels) as FilterName[];

/** Filtering by a personal detail would reveal it, so it needs permission. */
export const filtersFor = (user: User) =>
  can(user, "personal")
    ? filterNames
    : filterNames.filter((name) => name !== "gender" && name !== "language");

/** Picks the filters out of the page's URL, ignoring anything else. */
export function readFilters(
  user: User,
  searchParams: Record<string, string | string[] | undefined>,
) {
  const filters: Filters = {};
  for (const name of filtersFor(user)) {
    const value = searchParams[name];
    if (typeof value === "string" && value) filters[name] = value.slice(0, 100);
  }
  return filters;
}

/** Sorts grades in school order: K, 1, 2 … 12. */
export function compareGrades(a: string, b: string) {
  return (
    Number(b === "K") - Number(a === "K") ||
    a.localeCompare(b, "en", { numeric: true })
  );
}

/** Loads the choices for each filter from the values that are in use. */
export async function loadFilterOptions(user: User): Promise<FilterOptions> {
  const params: unknown[] = [];
  const { rows } = await query<{
    filter: FilterName;
    value: string;
    label: string;
  }>(
    `SELECT 'school' AS filter, school_id AS value, school_name AS label
       FROM public.schools
       WHERE ${visibleSchools(user, "school_id", params)}
     UNION SELECT 'grade', grade_level, grade_level FROM public.enrollments
     UNION SELECT 'status', status, status FROM public.students
     UNION SELECT 'gender', gender, gender FROM public.students
       WHERE gender IS NOT NULL
     UNION SELECT 'language', home_language, home_language FROM public.students
       WHERE home_language IS NOT NULL`,
    params,
  );

  const options: FilterOptions = {
    school: [],
    grade: [],
    status: [],
    gender: [],
    language: [],
  };
  for (const { filter, value, label } of rows) {
    options[filter].push({ value, label });
  }
  for (const name of filterNames) {
    options[name].sort((a, b) =>
      a.label.localeCompare(b.label, "en", { numeric: true }),
    );
  }
  options.grade.sort((a, b) => compareGrades(a.value, b.value));
  return options;
}
