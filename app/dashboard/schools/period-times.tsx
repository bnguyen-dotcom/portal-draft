"use client";

import { useState } from "react";
import type { Bells } from "../calendar/days";
import type { SaveState } from "../grades/actions";
import { mutedClass } from "../grades/styles";
import { type BellRow, rowsFromSimple } from "./bell-rows";
import BellsForm from "./bells-form";
import RowsForm from "./rows-form";

const sources = { simple: "Quick setup", rows: "Row by row" } as const;
export type Source = keyof typeof sources;

/** The two ways to set when periods meet. Saving one puts it to use. */
export default function PeriodTimes({
  save,
  bells,
  periods,
  source,
  rows,
  grades,
}: {
  save: (previous: SaveState, formData: FormData) => Promise<SaveState>;
  bells: Bells;
  periods: number;
  /** Which one calendars follow now. */
  source: Source;
  rows: BellRow[];
  grades: string[];
}) {
  const [shown, setShown] = useState(source);
  return (
    <>
      <div
        role="group"
        aria-label="How to enter times"
        className="mb-3 flex w-fit rounded-lg border border-zinc-300 p-0.5 dark:border-zinc-700"
      >
        {(Object.keys(sources) as Source[]).map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={shown === name}
            onClick={() => setShown(name)}
            className={`h-9 cursor-pointer rounded-md px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
              shown === name
                ? "bg-blue-600 text-white"
                : "hover:bg-zinc-100 dark:hover:bg-zinc-900"
            }`}
          >
            {sources[name]}
          </button>
        ))}
      </div>
      <p className={`mb-4 ${mutedClass}`}>
        {shown === "simple"
          ? "Every class is the same length, and the times are worked out for you."
          : "Set each period, lunch or break yourself, in any order."}{" "}
        {shown !== source &&
          `Calendars use ${sources[source].toLowerCase()} until you save this.`}
      </p>
      {/* Both stay on the page, so looking at one keeps what's typed in the other. */}
      <div hidden={shown !== "simple"}>
        <BellsForm save={save} bells={bells} periods={periods} />
      </div>
      <div hidden={shown !== "rows"}>
        <RowsForm
          save={save}
          saved={rows.length > 0 ? rows : rowsFromSimple(bells, periods)}
          grades={grades}
          schedule={bells.bell_schedule}
        />
      </div>
    </>
  );
}
