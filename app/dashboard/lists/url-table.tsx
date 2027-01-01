"use client";

import { ActiveTools } from "./column-menu";
import { type DataRow, TableView } from "./data-table";
import type { Column, TableState } from "./table-state";
import { useListUrl } from "./use-url";

/**
 * A table that shows one page of a longer list. Its sort and filters go in the
 * URL, so the server applies them to the whole list and not just this page.
 */
export default function UrlTable({
  columns,
  otherFilters = [],
  rows,
  state,
  path,
  keep,
}: {
  columns: Column[];
  /** Filters that have no column here, to list with the rest. */
  otherFilters?: Column[];
  rows: DataRow[];
  state: TableState;
  path: string;
  /** Anything else that must stay in the URL. */
  keep?: Record<string, string>;
}) {
  const { isPending, show } = useListUrl(path, keep);
  const tools = {
    columns,
    state,
    change: (next: TableState) => show(next),
  };
  return (
    <div aria-busy={isPending} className={isPending ? "opacity-60" : ""}>
      <ActiveTools {...tools} columns={[...columns, ...otherFilters]} />
      <TableView columns={columns} rows={rows} tools={tools} />
    </div>
  );
}
