"use client";

import { type ReactNode, useActionState, useRef, useState } from "react";
import { submitTo } from "../../submit-form";
import type { Bells } from "../calendar/days";
import type { SaveState } from "../grades/actions";
import {
  inputClass,
  mutedClass,
  primaryClass,
  secondaryClass,
} from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { type BellRow, typicalDay } from "./bell-rows";

type Save = (previous: SaveState, formData: FormData) => Promise<SaveState>;

const OTHER = "Other";
const names = {
  periods: ["Lunch", "Break", "Homeroom", "Advisory"],
  day: ["Class time", "Recess", "Lunch", "Snack"],
};

type Draft = {
  key: number;
  /** "1" to "12" for a period, a name from the list, or OTHER. */
  what: string;
  name: string;
  start: string;
  end: string;
  from: string;
  to: string;
};

function Cell({
  label,
  row,
  children,
}: {
  label: string;
  /** Only the first row shows its labels. The rest say theirs aloud. */
  row: number;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      <span className={row === 0 ? "" : "sr-only"}>
        {label}
        <span className="sr-only">, row {row + 1}</span>
      </span>
      {children}
    </label>
  );
}

/** Times entered one row at a time, with a button to add more. */
export default function RowsForm({
  save,
  saved,
  grades,
  schedule,
}: {
  save: Save;
  saved: BellRow[];
  /** The grades these rows can be for. */
  grades: string[];
  /** Leave out for elementary grades, which have no periods. */
  schedule?: Bells["bell_schedule"];
}) {
  const [state, action, isPending] = useActionState(save, null);
  const nextKey = useRef(saved.length);
  const list = names[schedule ? "periods" : "day"];
  const toDraft = (row: BellRow, key: number): Draft => {
    const isListed = row.label !== null && list.includes(row.label);
    return {
      key,
      what:
        row.period !== null ? `${row.period}` : isListed ? row.label! : OTHER,
      name: row.label ?? "",
      start: row.start,
      end: row.end,
      from: row.from ?? "",
      to: row.to ?? "",
    };
  };
  const [rows, setRows] = useState(() => saved.map(toDraft));

  const change = (key: number, changes: Partial<Draft>) =>
    setRows((all) =>
      all.map((row) => (row.key === key ? { ...row, ...changes } : row)),
    );

  function add() {
    const key = nextKey.current++;
    setRows((all) => {
      const last = Math.max(0, ...all.map(({ what }) => Number(what) || 0));
      return [
        ...all,
        {
          key,
          what: !schedule ? list[0] : last < 12 ? `${last + 1}` : OTHER,
          name: "",
          // Most things start when the one before them ends.
          start: all.at(-1)?.end ?? "",
          end: "",
          from: "",
          to: "",
        },
      ];
    });
  }

  const sent = rows.map(({ what, name, start, end, from, to }) => {
    const period = Number(what) || null;
    return {
      period,
      label: period ? null : what === OTHER ? name : what,
      start,
      end,
      from: from || null,
      to: to || null,
    };
  });

  return (
    <form onSubmit={submitTo(action)}>
      <input type="hidden" name="source" value="rows" />
      <input type="hidden" name="rows" value={JSON.stringify(sent)} />
      {schedule && (
        <label className="mb-4 flex w-fit max-w-full flex-col gap-1.5 text-sm font-medium">
          Periods
          <select
            name="schedule"
            defaultValue={schedule}
            className={inputClass}
          >
            <option value="daily">Every period, every day</option>
            <option value="odd_even">Odd and even days take turns</option>
          </select>
        </label>
      )}
      {rows.length === 0 && (
        <p className={`mb-3 ${mutedClass}`}>No times yet.</p>
      )}
      <ul className="flex flex-col gap-2 max-sm:gap-5">
        {rows.map((row, index) => (
          <li key={row.key} className="flex flex-wrap items-end gap-2">
            <Cell label="What" row={index}>
              <select
                value={row.what}
                onChange={(event) =>
                  change(row.key, { what: event.target.value })
                }
                className={`w-36 ${inputClass}`}
              >
                {schedule &&
                  Array.from({ length: 12 }, (_, period) => (
                    <option key={period} value={period + 1}>
                      Period {period + 1}
                    </option>
                  ))}
                {[...list, OTHER].map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </select>
            </Cell>
            {row.what === OTHER && (
              <Cell label="Name" row={index}>
                <input
                  value={row.name}
                  required
                  maxLength={40}
                  placeholder="Assembly"
                  onChange={(event) =>
                    change(row.key, { name: event.target.value })
                  }
                  className={`w-36 ${inputClass}`}
                />
              </Cell>
            )}
            <Cell label="Starts" row={index}>
              <input
                type="time"
                required
                value={row.start}
                onChange={(event) =>
                  change(row.key, { start: event.target.value })
                }
                className={`w-32 ${inputClass}`}
              />
            </Cell>
            <Cell label="Ends" row={index}>
              <input
                type="time"
                required
                value={row.end}
                onChange={(event) =>
                  change(row.key, { end: event.target.value })
                }
                className={`w-32 ${inputClass}`}
              />
            </Cell>
            {grades.length > 1 && (
              <Cell label="Grades" row={index}>
                <select
                  value={row.from}
                  onChange={(event) => {
                    const from = event.target.value;
                    const isAfter =
                      grades.indexOf(from) > grades.indexOf(row.to);
                    change(row.key, {
                      from,
                      to: !from ? "" : isAfter ? from : row.to,
                    });
                  }}
                  className={`w-28 ${inputClass}`}
                >
                  <option value="">All</option>
                  {grades.map((grade) => (
                    <option key={grade}>{grade}</option>
                  ))}
                </select>
              </Cell>
            )}
            {row.from && (
              <Cell label="Up to" row={index}>
                <select
                  value={row.to}
                  onChange={(event) =>
                    change(row.key, { to: event.target.value })
                  }
                  className={`w-20 ${inputClass}`}
                >
                  {grades.slice(grades.indexOf(row.from)).map((grade) => (
                    <option key={grade} value={grade}>
                      to {grade}
                    </option>
                  ))}
                </select>
              </Cell>
            )}
            <button
              type="button"
              aria-label={`Remove row ${index + 1}`}
              title="Remove"
              onClick={() =>
                setRows((all) => all.filter(({ key }) => key !== row.key))
              }
              className={`${secondaryClass} w-10 px-0`}
            >
              ✕
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <button type="button" onClick={add} className={secondaryClass}>
          <span aria-hidden="true">＋</span> Add a row
        </button>
        {!schedule && rows.length === 0 && (
          <button
            type="button"
            onClick={() => {
              setRows(typicalDay.map((row) => toDraft(row, nextKey.current++)));
            }}
            className={secondaryClass}
          >
            Start from a typical day
          </button>
        )}
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Save"}
        </button>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
