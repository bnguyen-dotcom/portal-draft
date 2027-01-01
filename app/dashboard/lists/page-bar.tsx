"use client";

import { type ReactNode, useRef } from "react";
import { inputClass, mutedClass, secondaryClass } from "../grades/styles";
import { PAGE_SIZES } from "./page-size";

export type Pages = {
  page: number;
  pageCount: number;
  size: number;
  /** How many rows all the pages have together. */
  total: number;
  goTo: (page: number) => void;
  /** Also gets the page that keeps the same rows in view. */
  setSize: (size: number, page: number) => void;
};

const format = (number: number) => number.toLocaleString("en-US");

/** How many rows to show, and the ways to get to the other pages. */
export function PageBar({
  page,
  pageCount,
  size,
  total,
  goTo,
  setSize,
  nouns = ["row", "rows"],
  isBelow = false,
  isPending = false,
}: Pages & {
  /** What the rows are, for one and for more. */
  nouns?: [string, string];
  /** Under the list: only the pages. */
  isBelow?: boolean;
  isPending?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const first = (page - 1) * size + 1;

  // Not a form, because some of these lists are inside one.
  function jump() {
    if (!input.current) return;
    const wanted = Math.round(Number(input.current.value)) || page;
    const number = Math.min(Math.max(wanted, 1), pageCount);
    input.current.value = String(number);
    if (number !== page) goTo(number);
  }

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
                const rows = Number(event.target.value);
                setSize(rows, Math.ceil(first / rows));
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
        <label className="flex items-center gap-2">
          Page
          <input
            // Puts the real page number back after a jump.
            key={`${page} ${pageCount}`}
            ref={input}
            defaultValue={page}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            onFocus={(event) => event.target.select()}
            onKeyDown={(event) => {
              if (event.key !== "Enter") return;
              event.preventDefault();
              jump();
            }}
            className={`w-16 text-center ${inputClass}`}
          />
        </label>
        of {format(pageCount)}
        <button
          type="button"
          disabled={pageCount === 1}
          onClick={jump}
          className={secondaryClass}
        >
          Go
        </button>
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

/** Goes around a list that's loaded whole. Short lists don't need pages. */
export function Paged({
  pages,
  isShort,
  children,
}: {
  pages: Pages;
  isShort: boolean;
  children: ReactNode;
}) {
  const top = useRef<HTMLDivElement>(null);
  if (isShort) return children;
  return (
    <div ref={top} className="scroll-mt-4">
      <PageBar {...pages} />
      {children}
      {pages.pageCount > 1 && (
        <PageBar
          {...pages}
          goTo={(page) => {
            pages.goTo(page);
            top.current?.scrollIntoView();
          }}
          isBelow
        />
      )}
    </div>
  );
}
