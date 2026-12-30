"use client";

import { useActionState } from "react";
import { submitTo } from "../../submit-form";
import type { Bells } from "../calendar/days";
import type { SaveState } from "../grades/actions";
import { inputClass, primaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";

export default function BellsForm({
  save,
  bells,
}: {
  save: (previous: SaveState, formData: FormData) => Promise<SaveState>;
  bells: Bells;
}) {
  const [state, action, isPending] = useActionState(save, null);
  const labelClass = "flex flex-col gap-1.5 text-sm font-medium";
  return (
    <form onSubmit={submitTo(action)}>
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
        <label className={labelClass}>
          Minutes per class
          <input
            type="number"
            name="minutes"
            required
            min={20}
            max={180}
            defaultValue={bells.class_minutes}
            className={`w-24 ${inputClass}`}
          />
        </label>
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Save"}
        </button>
      </div>
      <div className="mt-2">
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
