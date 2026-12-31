/** How a column sorts, and how it can be filtered. */
export type ColumnType = "text" | "number" | "grade" | "date";

export type Column = {
  /** Also its name in the URL, for lists that keep their filters there. */
  key: string;
  label: string;
  type?: ColumnType;
  /** Filter by ticking values, rather than by typing. Grades always do. */
  pick?: boolean;
  /** The values to tick. Lists that are loaded whole work these out. */
  options?: { value: string; label: string }[];
  /** Has no menu, such as a column of buttons. */
  plain?: boolean;
  /** Extra classes for its cells. */
  className?: string;
};

export type Value = string | number | null;

/**
 * What someone asked a list to show. A text filter has one entry, a ticked one
 * has every ticked value, and a number or date one has from and to.
 */
export type TableState = {
  search: string;
  sort: { key: string; desc: boolean } | null;
  filters: Record<string, string[]>;
};

export const emptyState: TableState = { search: "", sort: null, filters: {} };

type Kind = Pick<Column, "type" | "pick">;

export const isPicked = ({ type, pick }: Kind) => !!pick || type === "grade";
const isRange = (column: Kind) =>
  !isPicked(column) && (column.type === "number" || column.type === "date");

export const sortLabels: Record<ColumnType, [string, string]> = {
  text: ["A to Z", "Z to A"],
  number: ["Least to greatest", "Greatest to least"],
  grade: ["Lowest to highest", "Highest to lowest"],
  date: ["Oldest to newest", "Newest to oldest"],
};

/** Every word has to match, in any order. */
export const toWords = (text: string) =>
  text.split(/\s+/).filter(Boolean).slice(0, 5);

export const isNumber = (value: string) =>
  /^-?\d{1,12}(\.\d{1,6})?$/.test(value);

export const isDay = (value: string) => {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return false;
  const time = Date.parse(value);
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(value);
};

/** Leaves out anything that doesn't suit the column. Empty means no filter. */
export function cleanFilter(column: Kind, values: string[]) {
  if (isPicked(column)) {
    return [...new Set(values.map((value) => value.slice(0, 200)))].slice(
      0,
      200,
    );
  }
  if (isRange(column)) {
    const isValid = column.type === "number" ? isNumber : isDay;
    const range = [0, 1].map((index) => {
      const value = values[index]?.trim() ?? "";
      return isValid(value) ? value : "";
    });
    return range.some(Boolean) ? range : [];
  }
  const text = (values[0] ?? "").trim().slice(0, 100);
  return text ? [text] : [];
}

const rankGrade = (value: string) =>
  value.startsWith("K") ? 0 : Number.parseInt(value, 10) || -1;

export function compareValues(type: ColumnType, a: Value, b: Value) {
  if (type === "number") return Number(a) - Number(b);
  return (
    (type === "grade" ? rankGrade(String(a)) - rankGrade(String(b)) : 0) ||
    String(a).localeCompare(String(b), "en", { numeric: true })
  );
}

const isEmpty = (value: Value) => value === null || value === "";

function matches(column: Column, wanted: string[], value: Value) {
  if (isPicked(column)) return wanted.includes(String(value ?? ""));
  if (isRange(column)) {
    if (isEmpty(value)) return false;
    const type = column.type ?? "text";
    const [from, to] = wanted;
    return (
      (!from || compareValues(type, value, from) >= 0) &&
      (!to || compareValues(type, value, to) <= 0)
    );
  }
  const text = String(value ?? "").toLowerCase();
  return toWords(wanted[0].toLowerCase()).every((word) => text.includes(word));
}

export type ListRow = {
  /** What each column filters by, and sorts by unless `order` says otherwise. */
  values: Value[];
  /** For values that don't sort as they read, such as "May 2026". */
  order?: Value[];
};

const sortValue = ({ values, order }: ListRow, index: number) =>
  order?.[index] ?? values[index];

/** The rows to show, in order. Rows with nothing in the column come last. */
export function applyState<Row extends ListRow>(
  columns: Column[],
  rows: Row[],
  { search, sort, filters }: TableState,
) {
  const words = toWords(search.toLowerCase());
  const active = columns.flatMap((column, index) =>
    filters[column.key]?.length
      ? [{ column, index, wanted: filters[column.key] }]
      : [],
  );
  const shown = rows.filter(({ values }) => {
    const text = values.join(" ").toLowerCase();
    return (
      words.every((word) => text.includes(word)) &&
      active.every(({ column, index, wanted }) =>
        matches(column, wanted, values[index]),
      )
    );
  });
  const index = columns.findIndex(({ key }) => key === sort?.key);
  if (!sort || index < 0) return shown;
  const type = columns[index].type ?? "text";
  return shown.sort((one, two) => {
    const a = sortValue(one, index);
    const b = sortValue(two, index);
    if (isEmpty(a) || isEmpty(b))
      return Number(isEmpty(a)) - Number(isEmpty(b));
    return compareValues(type, a, b) * (sort.desc ? -1 : 1);
  });
}

/** Every value in a column, to tick. */
export function listOptions(column: Column, index: number, rows: ListRow[]) {
  const values = new Map(
    rows.map((row) => [String(row.values[index] ?? ""), sortValue(row, index)]),
  );
  return [...values]
    .sort(
      ([a, one], [b, two]) =>
        Number(!a) - Number(!b) ||
        compareValues(column.type ?? "text", one, two),
    )
    .map(([value]) => ({ value, label: value || "None" }));
}

/** Such as "9, 10" or "80 or more". */
export function describeFilter(column: Column, values: string[]) {
  if (isPicked(column)) {
    const labels = values.map(
      (value) =>
        column.options?.find((option) => option.value === value)?.label ??
        (value || "None"),
    );
    return labels.length > 3
      ? `${labels.slice(0, 2).join(", ")} and ${labels.length - 2} more`
      : labels.join(", ");
  }
  if (isRange(column)) {
    const [from, to] = values;
    if (from && to) return from === to ? from : `${from} to ${to}`;
    if (column.type === "date") return from ? `from ${from}` : `until ${to}`;
    return from ? `${from} or more` : `${to} or less`;
  }
  return `“${values[0]}”`;
}

/** Reads a list's sort and filters from the URL, ignoring anything else. */
export function readState(
  params: Record<string, string | string[] | undefined>,
  columns: Column[],
): TableState {
  const all = (name: string) => [params[name] ?? []].flat();
  const filters: TableState["filters"] = {};
  for (const column of columns) {
    if (column.plain) continue;
    const values = cleanFilter(
      column,
      all(column.key).filter((value) => value || !isPicked(column)),
    );
    if (values.length > 0) filters[column.key] = values;
  }
  const [sort = ""] = all("sort");
  const key = sort.replace(/^-/, "");
  return {
    search: (all("q")[0] ?? "").trim().slice(0, 100),
    sort: columns.some((column) => column.key === key && !column.plain)
      ? { key, desc: sort.startsWith("-") }
      : null,
    filters,
  };
}

/** The other way around: what to put in the URL. */
export function toQuery({ search, sort, filters }: Partial<TableState>) {
  return {
    ...(search && { q: search }),
    ...Object.fromEntries(
      Object.entries(filters ?? {}).filter(([, values]) => values.length > 0),
    ),
    ...(sort && { sort: `${sort.desc ? "-" : ""}${sort.key}` }),
  };
}

/** The page number in a URL. */
export const readPage = (page: unknown) =>
  /^[1-9]\d{0,5}$/.test(String(page)) ? Number(page) : 1;
