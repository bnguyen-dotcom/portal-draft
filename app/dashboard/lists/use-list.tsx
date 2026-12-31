"use client";

import { useMemo, useState } from "react";
import { inputClass, mutedClass } from "../grades/styles";
import { ActiveTools, ColumnButton, type Tools } from "./column-menu";
import {
  applyState,
  type Column,
  emptyState,
  isPicked,
  listOptions,
  type ListRow,
} from "./table-state";

/** Lists longer than this also get one box that looks in every column. */
const SEARCH_FROM = 10;

/** Sorts and filters a list that is already on the page. */
export function useList<Row extends ListRow>(given: Column[], rows: Row[]) {
  const [state, change] = useState(emptyState);
  const columns = useMemo(
    () =>
      given.map((column, index) =>
        isPicked(column) && !column.plain
          ? { ...column, options: listOptions(column, index, rows) }
          : column,
      ),
    [given, rows],
  );
  const shown = useMemo(
    () => applyState(columns, rows, state),
    [columns, rows, state],
  );
  return { shown, total: rows.length, tools: { columns, state, change } };
}

/** The search box, what is switched on, and how much is left. */
export function ListTools({
  tools,
  shown,
  total,
  asButtons = false,
  note,
}: {
  tools: Tools;
  shown: number;
  total: number;
  /** For lists without a heading row, where the menus have to go here. */
  asButtons?: boolean;
  /** Shown while some of the list is filtered out. */
  note?: string;
}) {
  if (total < 2) return null;
  const { columns, state, change } = tools;
  return (
    <div>
      {(total > SEARCH_FROM || asButtons) && (
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          {total > SEARCH_FROM && (
            <input
              type="search"
              value={state.search}
              maxLength={100}
              aria-label="Filter this list"
              placeholder="Filter this list"
              onChange={(event) =>
                change({ ...state, search: event.target.value })
              }
              onKeyDown={(event) => {
                // Inside a form, Enter would save the whole list.
                if (event.key === "Enter") event.preventDefault();
              }}
              className={`w-56 ${inputClass}`}
            />
          )}
          {asButtons && (
            <div
              role="group"
              aria-label="Sort or filter by"
              className="flex flex-wrap items-center gap-x-4 gap-y-1 font-medium"
            >
              {columns
                .filter(({ plain }) => !plain)
                .map((column) => (
                  <ColumnButton
                    key={column.key}
                    column={column}
                    tools={tools}
                  />
                ))}
            </div>
          )}
        </div>
      )}
      <ActiveTools {...tools} />
      <p role="status" className={shown < total ? `mb-3 ${mutedClass}` : ""}>
        {shown < total &&
          `Showing ${shown} of ${total}${note ? `. ${note}` : ""}`}
      </p>
    </div>
  );
}
