import Link from "next/link";
import pg from "pg";
import { logAccess } from "../lib/access";
import { query } from "../lib/db";
import type { User } from "../lib/session";
import FilterButton from "./lists/filter-button";
import { sizeQuery } from "./lists/page-size";
import Pager from "./lists/pager";
import { readSize } from "./lists/read-size";
import {
  filterConditions,
  type SqlColumn,
  sortExpression,
  toPatterns,
} from "./lists/table-sql";
import {
  type Column,
  emptyState,
  readPage,
  readState,
} from "./lists/table-state";
import UrlSearch from "./lists/url-search";
import UrlTable from "./lists/url-table";

/**
 * Private messages, and what families write or attach about an absence. The
 * whole table is left out, because searching could reveal a hidden column. It
 * goes by how the names start, so later tables like these are hidden too.
 */
const isPrivate = (table: string) => /^(message|absence_)/.test(table);

/** Lists the tables in the "public" schema and loads a page of one of them. */
async function loadTable(
  requested: string | undefined,
  urlParams: Record<string, string | string[] | undefined>,
) {
  const { rows } = await query<{ table_name: string }>(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
     ORDER BY table_name`,
  );
  const tables = rows
    .map((row) => row.table_name)
    .filter((name) => !isPrivate(name));

  // Only names that really exist are used, so the URL can't inject SQL.
  const selected = tables.find((name) => name === requested) ?? tables[0];
  if (!selected) {
    return { tables, selected, columns: [], state: emptyState, page: null };
  }

  const fields = await query<{ name: string; type: string }>(
    `SELECT column_name AS name, data_type AS type
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = $1
     ORDER BY ordinal_position`,
    [selected],
  );
  // The same goes for columns. The "in_" keeps them apart from the URL's own
  // names, such as "table" and "sort".
  const sql: Record<string, SqlColumn> = {};
  const columns = fields.rows.map(({ name, type }): Column => {
    const id = `t.${pg.escapeIdentifier(name)}`;
    const key = `in_${name}`;
    if (
      /^(smallint|integer|bigint|numeric|real|double precision)$/.test(type)
    ) {
      sql[key] = { sql: id, type: "number" };
    } else if (type === "date") {
      sql[key] = { sql: id, type: "date" };
    } else if (type === "timestamp with time zone") {
      // They're shown in UTC, so they're compared in UTC.
      sql[key] = { sql: `(${id} AT TIME ZONE 'UTC')`, type: "date" };
    } else {
      sql[key] = { sql: `(${id})::text`, type: "text" };
    }
    return {
      key,
      label: name,
      type: sql[key].type,
      className: "max-w-xs truncate",
    };
  });

  const state = readState(urlParams, columns);
  const params: unknown[] = [];
  // Reading whole rows as text is slow, so only when they search.
  const words = toPatterns(state.search);
  const conditions = [
    "TRUE",
    ...(words.length > 0
      ? [`t::text ILIKE ALL ($${params.push(words)}::text[])`]
      : []),
    ...filterConditions(state, sql, params),
  ];
  // Newest first where possible, so a record you just added is at the top.
  const orderBy =
    sortExpression(state, sql) ??
    (columns.some(({ label }) => label === "created_at")
      ? "t.created_at DESC"
      : null);
  const from = `FROM public.${pg.escapeIdentifier(selected)} t
    WHERE ${conditions.join(" AND ")}`;
  const count = await query<{ total: number }>(
    `SELECT count(*)::int AS total ${from}`,
    params,
  );
  const { total } = count.rows[0];
  const size = await readSize("tables", urlParams.rows);
  const pageCount = Math.max(1, Math.ceil(total / size));
  const page = Math.min(readPage(urlParams.page), pageCount);
  // The row's place in the table keeps ties in the same order on every page.
  const result = await query<Record<string, unknown>>(
    `SELECT t.* ${from}
     ORDER BY ${orderBy ? `${orderBy}, ` : ""}t.ctid
     LIMIT ${size} OFFSET ${(page - 1) * size}`,
    params,
  );
  return {
    tables,
    selected,
    columns,
    state,
    page: { rows: result.rows, page, pageCount, size, total },
  };
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return "(binary data)";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default async function DatabaseView({
  user,
  table,
  urlParams,
}: {
  user: User;
  table?: string;
  urlParams: Record<string, string | string[] | undefined>;
}) {
  const data = await loadTable(table, urlParams).catch((error: Error) => {
    console.error("Database query failed:", error.message);
    return null;
  });

  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load the database. Please try again later.
      </p>
    );
  }

  const { tables, selected, columns, state } = data;
  if (!data.page || !selected) {
    return (
      <p className="text-zinc-600 dark:text-zinc-400">
        Connected, but the database has no tables yet.
      </p>
    );
  }

  const { rows, ...counts } = data.page;
  await logAccess(user, "Opened table", {
    detail: [
      selected,
      `page ${counts.page}`,
      state.search && `search: ${state.search}`,
      Object.keys(state.filters).length > 0 && "filtered",
    ]
      .filter(Boolean)
      .join(", "),
  });
  const shared = { path: "/dashboard/tables", state };
  const list = {
    ...shared,
    keep: { table: selected, ...sizeQuery(counts.size) },
  };
  const pages = {
    ...shared,
    ...counts,
    list: "tables" as const,
    keep: { table: selected },
  };

  return (
    <>
      <nav aria-label="Tables" className="mb-4 flex flex-wrap gap-2">
        {tables.map((name) => (
          <Link
            key={name}
            href={{ pathname: "/dashboard/tables", query: { table: name } }}
            scroll={false}
            aria-current={name === selected ? "page" : undefined}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 aria-[current=page]:border-blue-600 aria-[current=page]:bg-blue-600 aria-[current=page]:text-white dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
          >
            {name}
          </Link>
        ))}
      </nav>

      <UrlSearch
        key={`${selected} ${state.search}`}
        {...list}
        label="Search this table"
      >
        <FilterButton key={selected} {...list} columns={columns} />
      </UrlSearch>
      <Pager {...pages} />
      <UrlTable
        key={selected}
        {...list}
        columns={columns}
        rows={rows.map((row, index) => ({
          id: String(index),
          values: columns.map(({ label }) => formatValue(row[label])),
        }))}
      />

      {counts.pageCount > 1 && <Pager {...pages} isBelow />}
    </>
  );
}
