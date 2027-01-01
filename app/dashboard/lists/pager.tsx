"use client";

import { inputClass, mutedClass, secondaryClass } from "../grades/styles";
import { PAGE_SIZES, sizeCookie, type SizedList, sizeQuery } from "./page-size";
import type { TableState } from "./table-state";
import { useListUrl } from "./use-url";

const YEAR = 60 * 60 * 24 * 365;

const format = (number: number) => number.toLocaleString("en-US");

/** Goes through the pages of a longer list, or straight to one of them. */
export default function Pager({
  list,
  path,
  state,
  page,
  pageCount,
  size,
  total,
  nouns = ["entry", "entries"],
  isBelow = false,
}: {
  list: SizedList;
  path: string;
  state: TableState;
  page: number;
  pageCount: number;
  size: number;
  total: number;
  /** What the rows are, for one and for more. */
  nouns?: [string, string];
  /** Under the list: only the pages, and they start at the top again. */
  isBelow?: boolean;
}) {
  const { isPending, show } = useListUrl(path);
  const goTo = (number: number, rows = size) => {
    const extra = {
      ...sizeQuery(rows),
      ...(number > 1 && { page: number }),
    };
    show(state, { extra, scroll: isBelow });
  };
  const first = (page - 1) * size + 1;

  return (
    <div
      aria-busy={isPending}
      className={`flex flex-wrap items-center gap-x-6 gap-y-3 text-sm ${
        isBelow ? "mt-4 justify-end" : "mb-3 justify-between"
      } ${isPending ? "opacity-60" : ""}`}
    >
      {!isBelow && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
          <label className="flex items-center gap-2 font-medium">
            Rows
            <select
              value={size}
              onChange={(event) => {
                const cookie = `${sizeCookie(list)}=${event.target.value}`;
                document.cookie = `${cookie}; path=/dashboard; max-age=${YEAR}; samesite=lax`;
                // Stays near the rows that were showing.
                const rows = Number(event.target.value);
                goTo(Math.ceil(first / rows), rows);
              }}
              className={inputClass}
            >
              {PAGE_SIZES.map((number) => (
                <option key={number}>{number}</option>
              ))}
            </select>
          </label>
          <p role="status" className={mutedClass}>
            {total === 0
              ? `No ${nouns[1]}`
              : `${format(first)}–${format(Math.min(total, first + size - 1))} of ${format(total)} ${nouns[total === 1 ? 0 : 1]}`}
          </p>
        </div>
      )}
      <nav
        aria-label={isBelow ? "Pages, below the list" : "Pages"}
        className="flex flex-wrap items-center gap-2"
      >
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => goTo(page - 1)}
          className={secondaryClass}
        >
          Previous
        </button>
        {/* The key puts the real page number back after a jump. */}
        <form
          key={`${page} ${pageCount}`}
          onSubmit={(event) => {
            event.preventDefault();
            const input = event.currentTarget.elements.namedItem("page");
            if (!(input instanceof HTMLInputElement)) return;
            const wanted = Math.round(Number(input.value)) || page;
            const number = Math.min(Math.max(wanted, 1), pageCount);
            input.value = String(number);
            if (number !== page) goTo(number);
          }}
          className="flex items-center gap-2"
        >
          <label className="flex items-center gap-2">
            Page
            <input
              name="page"
              defaultValue={page}
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              onFocus={(event) => event.target.select()}
              className={`w-16 text-center ${inputClass}`}
            />
          </label>
          of {format(pageCount)}
          <button
            type="submit"
            disabled={pageCount === 1}
            className={secondaryClass}
          >
            Go
          </button>
        </form>
        <button
          type="button"
          disabled={page >= pageCount}
          onClick={() => goTo(page + 1)}
          className={secondaryClass}
        >
          Next
        </button>
      </nav>
    </div>
  );
}
