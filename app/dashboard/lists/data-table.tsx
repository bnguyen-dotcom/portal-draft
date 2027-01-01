"use client";

import type { ReactNode } from "react";
import { boxClass } from "../grades/styles";
import { ColumnButton, type Tools } from "./column-menu";
import { Paged } from "./page-bar";
import type { Column, ListRow } from "./table-state";
import { ListTools, useList } from "./use-list";

export type DataRow = ListRow & {
  id: string;
  /** What each column shows, if that isn't just the value. */
  cells?: ReactNode[];
};

/** A heading that opens the column's sort and filter. */
export function ColumnHeading({
  column,
  tools,
  className,
}: {
  column: Column;
  tools: Tools | null;
  className: string;
}) {
  const { sort } = tools?.state ?? {};
  return (
    <th
      scope="col"
      aria-sort={
        sort?.key !== column.key
          ? undefined
          : sort.desc
            ? "descending"
            : "ascending"
      }
      className={`text-left font-semibold whitespace-nowrap ${className}`}
    >
      {tools && !column.plain ? (
        <ColumnButton column={column} tools={tools} />
      ) : (
        column.label
      )}
    </th>
  );
}

/** The table itself. `tools` is null when there's nothing to sort. */
export function TableView({
  columns,
  rows,
  tools,
  inCard = false,
}: {
  columns: Column[];
  rows: DataRow[];
  tools: Tools | null;
  /** Leaves out the border, for tables that are already in a box. */
  inCard?: boolean;
}) {
  const cellClass = inCard ? "py-2 pr-4" : "px-4 py-2.5";
  return (
    <div className={`relative overflow-x-auto ${inCard ? "" : boxClass}`}>
      <table className="w-full text-left text-sm">
        <thead className="border-b border-zinc-200 dark:border-zinc-800">
          <tr>
            {columns.map((column) => (
              <ColumnHeading
                key={column.key}
                column={column}
                tools={tools}
                className={cellClass}
              />
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {rows.map(({ id, values, cells }) => (
            <tr key={id}>
              {columns.map(({ key, className = "" }, index) => (
                <td key={key} className={`${cellClass} ${className}`}>
                  {cells?.[index] ?? values[index] ?? "—"}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={columns.length} className={cellClass}>
                Nothing matches these filters.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

/** A table that is loaded whole, which people can sort and filter. */
export default function DataTable({
  columns,
  rows,
  inCard,
}: {
  columns: Column[];
  rows: DataRow[];
  inCard?: boolean;
}) {
  const { shown, visible, pages, isShort, total, tools } = useList(
    columns,
    rows,
  );
  return (
    <>
      <ListTools tools={tools} shown={shown.length} total={total} />
      <Paged pages={pages} isShort={isShort}>
        <TableView
          // These have the values to tick, which the given ones don't.
          columns={tools.columns}
          rows={visible}
          tools={total > 1 ? tools : null}
          inCard={inCard}
        />
      </Paged>
    </>
  );
}
