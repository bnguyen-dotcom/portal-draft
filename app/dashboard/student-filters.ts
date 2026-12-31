import { visibleSchools } from "../lib/access";
import { query } from "../lib/db";
import { can, type User } from "../lib/session";
import type { Column } from "./lists/table-state";

/** The student list's columns. Each key is also its name in the URL. */
export const studentColumns = [
  { key: "name", label: "Name" },
  { key: "id", label: "Student ID" },
  { key: "school", label: "School", pick: true },
  { key: "grade", label: "Grade", type: "grade" },
  { key: "status", label: "Status", pick: true },
] satisfies Column[];

/** Filters about details that aren't in the list. */
const personalColumns = [
  { key: "gender", label: "Gender", pick: true },
  { key: "language", label: "Home language", pick: true },
] satisfies Column[];

type FilterName = "school" | "grade" | "status" | "gender" | "language";

/** Filtering by a personal detail would reveal it, so it needs permission. */
export const columnsFor = (user: User): Column[] =>
  can(user, "personal")
    ? [...studentColumns, ...personalColumns]
    : studentColumns;

/** Sorts grades in school order: K, 1, 2 … 12. */
export function compareGrades(a: string, b: string) {
  return (
    Number(b === "K") - Number(a === "K") ||
    a.localeCompare(b, "en", { numeric: true })
  );
}

/** The person's columns, with the values that are in use to tick. */
export async function loadColumns(user: User): Promise<Column[]> {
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
  return columnsFor(user).map((column) => {
    if (!column.pick && column.type !== "grade") return column;
    const options = rows
      .filter(({ filter }) => filter === column.key)
      .map(({ value, label }) => ({ value, label }))
      .sort((a, b) =>
        column.type === "grade"
          ? compareGrades(a.value, b.value)
          : a.label.localeCompare(b.label, "en", { numeric: true }),
      );
    return { ...column, options };
  });
}
