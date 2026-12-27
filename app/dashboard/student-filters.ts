import { query } from "../lib/db";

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

/** Picks the filters out of the page's URL, ignoring anything else. */
export function readFilters(
  searchParams: Record<string, string | string[] | undefined>,
) {
  const filters: Filters = {};
  for (const name of filterNames) {
    const value = searchParams[name];
    if (typeof value === "string" && value) filters[name] = value.slice(0, 100);
  }
  return filters;
}

/** Loads the choices for each filter from the values that are in use. */
export async function loadFilterOptions(): Promise<FilterOptions> {
  const { rows } = await query<{
    filter: FilterName;
    value: string;
    label: string;
  }>(
    `SELECT 'school' AS filter, school_id AS value, school_name AS label
       FROM public.schools
     UNION SELECT 'grade', grade_level, grade_level FROM public.enrollments
     UNION SELECT 'status', status, status FROM public.students
     UNION SELECT 'gender', gender, gender FROM public.students
       WHERE gender IS NOT NULL
     UNION SELECT 'language', home_language, home_language FROM public.students
       WHERE home_language IS NOT NULL`,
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
  // Numeric sorting puts grade 10 after 9 rather than after 1.
  for (const name of filterNames) {
    options[name].sort((a, b) =>
      a.label.localeCompare(b.label, "en", { numeric: true }),
    );
  }
  // Kindergarten comes before grade 1.
  options.grade.sort(
    (a, b) => Number(b.value === "K") - Number(a.value === "K"),
  );
  return options;
}
