"use client";

import { type ReactNode, useState } from "react";
import type { Column, ListRow } from "./table-state";
import { ListTools, useList } from "./use-list";

/** A list without a heading row, which people can still sort and filter. */
export default function DataList({
  columns,
  rows,
  className,
  itemClassName,
  note,
  limit = Infinity,
}: {
  columns: Column[];
  rows: (ListRow & { id: string; item: ReactNode })[];
  className?: string;
  itemClassName?: string;
  /** Shown while some of the list is filtered out. */
  note?: string;
  /** Folds away the rest until someone asks for it. */
  limit?: number;
}) {
  const { shown, total, tools } = useList(columns, rows);
  const [showsAll, setShowsAll] = useState(false);
  const visible = showsAll ? shown : shown.slice(0, limit);
  return (
    <>
      <ListTools
        tools={tools}
        shown={shown.length}
        total={total}
        note={note}
        asButtons
      />
      {shown.length === 0 ? (
        <p>Nothing matches these filters.</p>
      ) : (
        <ul className={className}>
          {visible.map(({ id, item }) => (
            <li key={id} className={itemClassName}>
              {item}
            </li>
          ))}
        </ul>
      )}
      {shown.length > limit && (
        <button
          type="button"
          aria-expanded={showsAll}
          onClick={() => setShowsAll(!showsAll)}
          className="mt-2 cursor-pointer rounded text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
        >
          {showsAll ? "Show less" : `Show ${shown.length - limit} more`}
        </button>
      )}
    </>
  );
}
