"use client";

import { useActionState, useState } from "react";
import { submitTo } from "../../submit-form";
import { type Bells, meets, periodTime } from "../calendar/days";
import type { SaveState } from "../grades/actions";
import { inputClass, mutedClass, primaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";

/** When each period meets, for one kind of day or two. */
export function BellTimes({
  bells,
  periods,
}: {
  bells: Bells;
  periods: number;
}) {
  const all = Array.from({ length: periods }, (_, index) => index + 1);
  const days =
    bells.bell_schedule === "daily"
      ? [{ label: "Every day", index: 0 }]
      : [
          { label: "Odd days", index: 0 },
          { label: "Even days", index: 1 },
        ];
  return (
    <div className="flex flex-wrap gap-x-12 gap-y-4 text-sm">
      {days.map(({ label, index }) => (
        <div key={label}>
          <h3 className="mb-1 font-medium">{label}</h3>
          <ul className={mutedClass}>
            {all
              .filter((period) => meets(bells, period, index))
              .map((period) => (
                <li key={period}>
                  Period {period}: {periodTime(bells, period)}
                </li>
              ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

function readBells(form: HTMLFormElement): Bells | null {
  const data = new FormData(form);
  const bells = {
    bell_schedule: data.get("schedule") as Bells["bell_schedule"],
    first_class_at: String(data.get("start")),
    class_minutes: Number(data.get("minutes")),
    passing_minutes: Number(data.get("passing")),
    lunch_minutes: Number(data.get("lunch")),
    lunch_after: Number(data.get("lunch_after")),
  };
  // Half-typed numbers don't make a timetable.
  return form.checkValidity() ? bells : null;
}

export default function BellsForm({
  save,
  bells,
  periods,
}: {
  save: (previous: SaveState, formData: FormData) => Promise<SaveState>;
  bells: Bells;
  periods: number;
}) {
  const [state, action, isPending] = useActionState(save, null);
  const [shown, setShown] = useState(bells);
  const labelClass = "flex flex-col gap-1.5 text-sm font-medium";
  const numbers = [
    {
      name: "minutes",
      label: "Minutes per class",
      value: bells.class_minutes,
      min: 20,
      max: 180,
    },
    {
      name: "passing",
      label: "Minutes between",
      value: bells.passing_minutes,
      min: 0,
      max: 30,
    },
    {
      name: "lunch",
      label: "Lunch minutes",
      value: bells.lunch_minutes,
      min: 0,
      max: 90,
    },
  ];
  return (
    <form
      onSubmit={submitTo(action)}
      onChange={(event) => {
        const { schedule, lunch_after } = event.currentTarget
          .elements as unknown as Record<string, HTMLSelectElement>;
        // Odd and even days have about half the classes, so lunch moves too.
        if (event.target === (schedule as EventTarget)) {
          lunch_after.value = schedule.value === "daily" ? "4" : "2";
        }
        const next = readBells(event.currentTarget);
        if (next) setShown(next);
      }}
    >
      <div className="flex flex-wrap items-end gap-3">
        <label className={labelClass}>
          Periods
          <select
            name="schedule"
            defaultValue={bells.bell_schedule}
            className={inputClass}
          >
            <option value="daily">Every period, every day</option>
            <option value="odd_even">Odd and even days take turns</option>
          </select>
        </label>
        <label className={labelClass}>
          First class starts
          <input
            type="time"
            name="start"
            required
            defaultValue={bells.first_class_at.slice(0, 5)}
            className={inputClass}
          />
        </label>
        {numbers.map(({ name, label, value, min, max }) => (
          <label key={name} className={labelClass}>
            {label}
            <input
              type="number"
              name={name}
              required
              min={min}
              max={max}
              defaultValue={value}
              className={`w-24 ${inputClass}`}
            />
          </label>
        ))}
        <label className={labelClass}>
          Lunch comes after
          <select
            name="lunch_after"
            defaultValue={bells.lunch_after}
            className={inputClass}
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((slot) => (
              <option key={slot} value={slot}>
                {slot === 1 ? "1 class" : `${slot} classes`}
              </option>
            ))}
          </select>
        </label>
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="mt-2 mb-3">
        <SaveMessage state={state} />
      </div>
      <BellTimes bells={shown} periods={periods} />
    </form>
  );
}
