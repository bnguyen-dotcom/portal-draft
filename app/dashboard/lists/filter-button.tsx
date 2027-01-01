"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";
import { primaryClass, secondaryClass } from "../grades/styles";
import { FilterField, Icon, popoverClass, type Tools } from "./column-menu";
import { cleanFilter, type Column, type TableState } from "./table-state";
import { useListUrl } from "./use-url";

const WIDTH = 320;
/** What the buttons under the filters need. */
const BUTTONS = 84;

function Filters({
  columns,
  saved,
  height,
  apply,
}: {
  columns: Column[];
  saved: TableState["filters"];
  height: number;
  apply: (filters: TableState["filters"]) => void;
}) {
  const [draft, setDraft] = useState(saved);
  const submit = () =>
    apply(
      Object.fromEntries(
        columns
          .map((column) => [
            column.key,
            cleanFilter(column, draft[column.key] ?? []),
          ])
          .filter(([, values]) => values.length > 0),
      ),
    );
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    submit();
  };
  return (
    <>
      <div
        style={{ maxHeight: height }}
        className="flex flex-col gap-4 overflow-y-auto p-3"
      >
        {columns.map((column) => (
          <FilterField
            key={column.key}
            column={column}
            title={column.label}
            draft={draft[column.key] ?? []}
            setDraft={(values) => setDraft({ ...draft, [column.key]: values })}
            onKeyDown={onKeyDown}
          />
        ))}
      </div>
      <div className="flex gap-2 border-t border-zinc-200 p-3 dark:border-zinc-800">
        <button
          type="button"
          onClick={submit}
          className={`flex-1 ${primaryClass}`}
        >
          Apply filters
        </button>
        {Object.keys(saved).length > 0 && (
          <button
            type="button"
            onClick={() => apply({})}
            className={secondaryClass}
          >
            Clear all
          </button>
        )}
      </div>
    </>
  );
}

/** A filter icon that opens the filters of every column in one place. */
export function FilterMenu({
  columns,
  state,
  change,
  isPending = false,
}: Tools & { isPending?: boolean }) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const [height, setHeight] = useState(0);
  const [isOpen, setIsOpen] = useState(false);
  const count = Object.keys(state.filters).length;
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-haspopup="dialog"
        aria-label={count > 0 ? `Filters, ${count} on` : "Filters"}
        aria-busy={isPending}
        title="Filters"
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          // Apply stays on the screen, and the filters above it scroll.
          setHeight(Math.max(200, window.innerHeight - box.bottom - BUTTONS));
          const room = document.documentElement.clientWidth - WIDTH - 8;
          setPlace({
            left: Math.max(8, Math.min(box.left, room)) + window.scrollX,
            top: box.bottom + window.scrollY + 4,
          });
        }}
        className={`flex items-center gap-2 ${secondaryClass} ${
          isPending ? "opacity-60" : ""
        }`}
      >
        <Icon
          large
          filled={count > 0}
          path="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z"
        />
        {count > 0 && (
          <span className="flex size-5 items-center justify-center rounded-full bg-blue-600 text-xs text-white">
            {count}
          </span>
        )}
      </button>
      {count > 0 && (
        <button
          type="button"
          onClick={() => change({ ...state, filters: {} })}
          className={secondaryClass}
        >
          Reset filters
        </button>
      )}
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="dialog"
        aria-label="Filters"
        onToggle={(event) => setIsOpen(event.newState === "open")}
        style={{
          ...place,
          width: WIDTH,
          maxWidth: "calc(100vw - 16px)",
          right: "auto",
          bottom: "auto",
        }}
        className={popoverClass}
      >
        {isOpen && (
          <Filters
            columns={columns.filter(({ plain }) => !plain)}
            saved={state.filters}
            height={height}
            apply={(filters) => {
              change({ ...state, filters });
              menu.current?.hidePopover();
            }}
          />
        )}
      </div>
    </>
  );
}

/** The same, for lists that keep their filters in the URL. */
export default function FilterButton({
  path,
  keep,
  ...tools
}: Omit<Tools, "change"> & {
  path: string;
  /** Anything else that must stay in the URL. */
  keep?: Record<string, string>;
}) {
  const { isPending, show } = useListUrl(path, keep);
  return (
    <FilterMenu
      {...tools}
      change={(state) => show(state)}
      isPending={isPending}
    />
  );
}
