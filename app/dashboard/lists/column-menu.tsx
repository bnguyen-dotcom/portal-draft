"use client";

import { type KeyboardEvent, useId, useRef, useState } from "react";
import { inputClass, primaryClass, secondaryClass } from "../grades/styles";
import {
  cleanFilter,
  type Column,
  describeFilter,
  isPicked,
  sortLabels,
  type TableState,
} from "./table-state";

export type Tools = {
  /** With their options filled in. */
  columns: Column[];
  state: TableState;
  change: (state: TableState) => void;
};

const WIDTH = 288;

export const popoverClass =
  "absolute m-0 rounded-xl border border-zinc-200 bg-white text-left text-sm font-normal whitespace-normal text-zinc-900 shadow-lg dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100";

const withFilter = (state: TableState, key: string, values: string[]) => ({
  ...state,
  filters: Object.fromEntries(
    Object.entries({ ...state.filters, [key]: values }).filter(
      ([, wanted]) => wanted.length > 0,
    ),
  ),
});

export function Icon({
  path,
  filled,
  large,
}: {
  path: string;
  filled?: boolean;
  large?: boolean;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={large ? "2" : "2.5"}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={`shrink-0 ${large ? "size-5" : "size-3.5"}`}
    >
      <path d={path} />
    </svg>
  );
}

/** Chooses what one column has to match. */
export function FilterField({
  column,
  title,
  draft,
  setDraft,
  onKeyDown,
}: {
  column: Column;
  /** The column's name, where there's more than one. */
  title?: string;
  draft: string[];
  setDraft: (values: string[]) => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  const { label, options = [] } = column;
  const type = column.type ?? "text";
  const [find, setFind] = useState("");
  const setAt = (index: number, value: string) =>
    setDraft(
      [0, 1].map((item) => (item === index ? value : (draft[item] ?? ""))),
    );
  return isPicked(column) ? (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-medium">{title ?? "Show only"}</legend>
      {options.length > 10 && (
        <input
          type="search"
          value={find}
          aria-label={`Find a value in ${label}`}
          placeholder="Find"
          onChange={(event) => setFind(event.target.value)}
          onKeyDown={onKeyDown}
          className={`mb-2 w-full ${inputClass}`}
        />
      )}
      <div className="max-h-52 overflow-y-auto">
        {options
          .filter((option) =>
            option.label.toLowerCase().includes(find.trim().toLowerCase()),
          )
          .map(({ value, label: text }) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded px-1 py-1 hover:bg-zinc-100 dark:hover:bg-zinc-900"
            >
              <input
                type="checkbox"
                checked={draft.includes(value)}
                onChange={(event) =>
                  setDraft(
                    event.target.checked
                      ? [...draft, value]
                      : draft.filter((item) => item !== value),
                  )
                }
              />
              <span className="min-w-0 break-words">{text}</span>
            </label>
          ))}
      </div>
    </fieldset>
  ) : type === "number" || type === "date" ? (
    <div className="grid grid-cols-2 gap-2">
      {(type === "date" ? ["From", "To"] : ["At least", "At most"]).map(
        (text, index) => (
          <label key={text} className="flex min-w-0 flex-col gap-1">
            <span className="font-medium">
              {title ? `${title}, ${text.toLowerCase()}` : text}
            </span>
            <input
              type={type}
              step={type === "number" ? "any" : undefined}
              value={draft[index] ?? ""}
              onChange={(event) => setAt(index, event.target.value)}
              onKeyDown={onKeyDown}
              className={`w-full min-w-0 ${inputClass}`}
            />
          </label>
        ),
      )}
    </div>
  ) : (
    <label className="flex flex-col gap-1">
      <span className="font-medium">
        {title ? `${title} contains` : "Contains"}
      </span>
      <input
        type="search"
        value={draft[0] ?? ""}
        maxLength={100}
        onChange={(event) => setDraft([event.target.value])}
        onKeyDown={onKeyDown}
        className={`w-full ${inputClass}`}
      />
    </label>
  );
}

function MenuBody({
  column,
  tools: { state, change },
  close,
}: {
  column: Column;
  tools: Tools;
  close: () => void;
}) {
  const { key } = column;
  const type = column.type ?? "text";
  const saved = state.filters[key] ?? [];
  const [draft, setDraft] = useState(saved);
  const update = (next: TableState) => {
    change(next);
    close();
  };
  const apply = (values: string[]) =>
    update(withFilter(state, key, cleanFilter(column, values)));
  // These sit inside other forms, where Enter would save the whole list.
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    apply(draft);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        {[false, true].map((desc) => {
          const isOn = state.sort?.key === key && state.sort.desc === desc;
          return (
            <button
              key={String(desc)}
              type="button"
              aria-pressed={isOn}
              onClick={() =>
                update({ ...state, sort: isOn ? null : { key, desc } })
              }
              className={`flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-blue-600 ${
                isOn
                  ? "bg-blue-600 font-medium text-white"
                  : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
              }`}
            >
              <Icon
                path={desc ? "M12 5v14M6 13l6 6 6-6" : "M12 19V5M6 11l6-6 6 6"}
              />
              Sort{" "}
              {sortLabels[type][desc ? 1 : 0]
                .toLowerCase()
                .replace(/\b([az])\b/g, (letter) => letter.toUpperCase())}
            </button>
          );
        })}
      </div>
      <div className="border-t border-zinc-200 pt-3 dark:border-zinc-800">
        <FilterField
          column={column}
          draft={draft}
          setDraft={setDraft}
          onKeyDown={onKeyDown}
        />
      </div>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => apply(draft)}
          className={`flex-1 ${primaryClass}`}
        >
          Apply filter
        </button>
        {saved.length > 0 && (
          <button
            type="button"
            onClick={() => apply([])}
            className={secondaryClass}
          >
            Clear
          </button>
        )}
      </div>
    </div>
  );
}

/** A column's name, which opens its sort and filter. */
export function ColumnButton({
  column,
  tools,
}: {
  column: Column;
  tools: Tools;
}) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);
  const [place, setPlace] = useState({ left: 0, top: 0 });
  const [isOpen, setIsOpen] = useState(false);
  const { sort, filters } = tools.state;
  const isSorted = sort?.key === column.key;
  const isFiltered = !!filters[column.key]?.length;

  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-haspopup="dialog"
        title={`Sort or filter by ${column.label.toLowerCase()}`}
        onClick={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const room = document.documentElement.clientWidth - WIDTH - 8;
          setPlace({
            left: Math.max(8, Math.min(box.left, room)) + window.scrollX,
            top: box.bottom + window.scrollY + 4,
          });
        }}
        className={`-mx-1.5 inline-flex cursor-pointer items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left hover:bg-zinc-200 focus-visible:outline-2 focus-visible:outline-blue-600 dark:hover:bg-zinc-800 ${
          isSorted || isFiltered ? "text-blue-600 dark:text-blue-400" : ""
        }`}
      >
        {column.label}
        {isSorted && (
          <Icon
            path={sort.desc ? "M12 5v14M6 13l6 6 6-6" : "M12 19V5M6 11l6-6 6 6"}
          />
        )}
        {isFiltered && <Icon filled path="M3 4h18l-7 8.5V19l-4 2v-8.5L3 4z" />}
        {!isSorted && !isFiltered && (
          <span className="opacity-50">
            <Icon path="M6 9l6 6 6-6" />
          </span>
        )}
      </button>
      {/* A popover isn't cut off by the table's scrolling box. */}
      <div
        ref={menu}
        id={id}
        popover="auto"
        role="dialog"
        aria-label={`Sort or filter by ${column.label.toLowerCase()}`}
        onToggle={(event) => setIsOpen(event.newState === "open")}
        style={{ ...place, width: WIDTH, right: "auto", bottom: "auto" }}
        className={`p-3 ${popoverClass}`}
      >
        {isOpen && (
          <MenuBody
            column={column}
            tools={tools}
            close={() => menu.current?.hidePopover()}
          />
        )}
      </div>
    </>
  );
}

const chipClass =
  "flex cursor-pointer items-center gap-1.5 rounded-full bg-blue-100 px-3 py-1 text-sm text-blue-900 hover:bg-blue-200 focus-visible:outline-2 focus-visible:outline-blue-600 dark:bg-blue-950 dark:text-blue-100 dark:hover:bg-blue-900";

/** What the list is sorted and filtered by. Each can be taken off. */
export function ActiveTools({ columns, state, change }: Tools) {
  const { sort, filters } = state;
  const sorted = columns.find(({ key }) => key === sort?.key);
  const filtered = columns.filter(({ key }) => filters[key]?.length);
  if (!sorted && filtered.length === 0) return null;
  return (
    <ul
      aria-label="Active sort and filters"
      className="mb-3 flex flex-wrap items-center gap-2"
    >
      {filtered.map((column) => {
        const text = `${column.label}: ${describeFilter(column, filters[column.key])}`;
        return (
          <li key={column.key}>
            <button
              type="button"
              aria-label={`Remove filter ${text}`}
              onClick={() => change(withFilter(state, column.key, []))}
              className={chipClass}
            >
              {text} <span aria-hidden="true">×</span>
            </button>
          </li>
        );
      })}
      {sorted && sort && (
        <li>
          <button
            type="button"
            aria-label={`Stop sorting by ${sorted.label}`}
            onClick={() => change({ ...state, sort: null })}
            className={chipClass}
          >
            Sorted by {sorted.label.toLowerCase()},{" "}
            {sortLabels[sorted.type ?? "text"][sort.desc ? 1 : 0]}{" "}
            <span aria-hidden="true">×</span>
          </button>
        </li>
      )}
      {filtered.length + (sorted ? 1 : 0) > 1 && (
        <li>
          <button
            type="button"
            onClick={() => change({ ...state, sort: null, filters: {} })}
            className="cursor-pointer rounded px-2 py-1 text-sm font-medium hover:underline focus-visible:outline-2 focus-visible:outline-blue-600"
          >
            Clear all
          </button>
        </li>
      )}
    </ul>
  );
}
