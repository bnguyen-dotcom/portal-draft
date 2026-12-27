import Link from "next/link";
import pg from "pg";
import { getPool } from "../lib/db";

const ROW_LIMIT = 50;

/** Lists the tables in the "public" schema and loads rows from one of them. */
async function loadTable(requested: string | undefined) {
  const pool = getPool();
  const { rows } = await pool.query<{
    table_name: string;
    has_created_at: boolean;
  }>(
    `SELECT t.table_name, EXISTS (
       SELECT 1 FROM information_schema.columns c
       WHERE c.table_schema = t.table_schema AND c.table_name = t.table_name
         AND c.column_name = 'created_at'
     ) AS has_created_at
     FROM information_schema.tables t
     WHERE t.table_schema = 'public' ORDER BY t.table_name`,
  );
  const tables = rows.map((row) => row.table_name);

  // Only names that really exist are used, so the URL can't inject SQL.
  const selected = tables.find((name) => name === requested) ?? tables[0];
  if (!selected) return { tables, selected, result: null };

  // Newest first where possible, so a record you just added is at the top.
  const newestFirst = rows.find((row) => row.table_name === selected)
    ?.has_created_at;
  const orderBy = newestFirst ? "ORDER BY created_at DESC" : "";
  const result = await pool.query<Record<string, unknown>>(
    `SELECT * FROM public.${pg.escapeIdentifier(selected)} ${orderBy} LIMIT ${ROW_LIMIT + 1}`,
  );
  return { tables, selected, result };
}

function formatValue(value: unknown) {
  if (value === null || value === undefined) return "—";
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return "(binary data)";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default async function DatabaseView({ table }: { table?: string }) {
  const data = await loadTable(table).catch((error: Error) => {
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

  const { tables, selected, result } = data;
  if (!result) {
    return (
      <p className="text-zinc-600 dark:text-zinc-400">
        Connected, but the database has no tables yet.
      </p>
    );
  }

  const rows = result.rows.slice(0, ROW_LIMIT);
  const hasMore = result.rows.length > ROW_LIMIT;

  return (
    <>
      <nav aria-label="Tables" className="mb-4 flex flex-wrap gap-2">
        {tables.map((name) => (
          <Link
            key={name}
            href={{ pathname: "/dashboard", query: { table: name } }}
            scroll={false}
            aria-current={name === selected ? "page" : undefined}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-zinc-100 aria-[current=page]:border-blue-600 aria-[current=page]:bg-blue-600 aria-[current=page]:text-white dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
          >
            {name}
          </Link>
        ))}
      </nav>

      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              {result.fields.map((field) => (
                <th
                  key={field.name}
                  scope="col"
                  className="px-4 py-3 font-semibold whitespace-nowrap"
                >
                  {field.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {rows.map((row, index) => (
              <tr key={index}>
                {result.fields.map((field) => (
                  <td key={field.name} className="max-w-xs truncate px-4 py-3">
                    {formatValue(row[field.name])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
        {rows.length === 0
          ? "This table is empty."
          : hasMore
            ? `Showing ${ROW_LIMIT} rows. This table has more.`
            : `${rows.length} ${rows.length === 1 ? "row" : "rows"}`}
      </p>
    </>
  );
}
