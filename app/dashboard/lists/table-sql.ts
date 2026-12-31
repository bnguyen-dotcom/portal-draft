import { type Column, isPicked, type TableState, toWords } from "./table-state";

/**
 * How to read a column in SQL. The expression goes into the query as it is, so
 * it must come from our own code, never from the URL.
 */
export type SqlColumn = Pick<Column, "type" | "pick"> & { sql: string };

/** The escaping makes % and _ match literally. */
export const toPatterns = (text: string) =>
  toWords(text).map((word) => `%${word.replace(/[\\%_]/g, "\\$&")}%`);

/** One condition per filter. Adds the filters' values to `params`. */
export function filterConditions(
  { filters }: Pick<TableState, "filters">,
  columns: Record<string, SqlColumn>,
  params: unknown[],
) {
  const add = (value: unknown) => `$${params.push(value)}`;
  return Object.entries(filters).flatMap(([key, values]) => {
    if (!Object.hasOwn(columns, key)) return [];
    const { sql, type, pick } = columns[key];
    if (isPicked({ type, pick })) {
      return [`(${sql})::text = ANY (${add(values)}::text[])`];
    }
    if (type === "number" || type === "date") {
      const cast = type === "number" ? "numeric" : "date";
      const [from, to] = values;
      return [
        ...(from ? [`${sql} >= ${add(from)}::${cast}`] : []),
        ...(to ? [`${sql} <= ${add(to)}::${cast}`] : []),
      ];
    }
    return [`(${sql})::text ILIKE ALL (${add(toPatterns(values[0]))}::text[])`];
  });
}

/** What to sort by, or null to keep the list's usual order. */
export function sortExpression(
  { sort }: Pick<TableState, "sort">,
  columns: Record<string, SqlColumn>,
) {
  if (!sort || !Object.hasOwn(columns, sort.key)) return null;
  const { sql, type } = columns[sort.key];
  // Kindergarten comes before first grade, and 9 before 10.
  const by =
    type === "grade"
      ? `(CASE WHEN ${sql} = 'K' THEN 0
           WHEN ${sql} ~ '^[0-9]{1,2}$' THEN (${sql})::int END)`
      : sql;
  return `${by} ${sort.desc ? "DESC" : "ASC"} NULLS LAST`;
}
