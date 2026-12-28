"use client";

import { useActionState } from "react";
import { submitTo } from "../../../submit-form";
import { SaveMessage } from "../../users/access-fields";
import { savePeriods } from "../actions";
import type { Period } from "../data";
import { termLabels } from "../rules";
import { boxClass, inputClass, primaryClass } from "../styles";

export default function PeriodsForm({
  districtId,
  name,
  schoolYear,
  periods,
}: {
  districtId: string;
  name: string;
  schoolYear: string;
  periods: Period[];
}) {
  const [state, action, isPending] = useActionState(
    savePeriods.bind(null, districtId, schoolYear),
    null,
  );
  return (
    <form
      onSubmit={submitTo(action)}
      className={`mb-6 max-w-2xl p-5 ${boxClass}`}
    >
      <h2 className="mb-4 text-lg font-semibold">
        {name}, {schoolYear}
      </h2>
      {(["fall", "spring"] as const).map((term) => {
        const period = periods.find((item) => item.term === term);
        return (
          <fieldset key={term} className="mb-5 min-w-0">
            <legend className="mb-2 font-medium">{termLabels[term]}</legend>
            <div className="flex flex-wrap gap-3">
              {[
                { key: "from", label: "First day", value: period?.from_day },
                { key: "to", label: "Last day", value: period?.to_day },
                {
                  key: "closes",
                  label: "Grades close after",
                  value: period?.closes_on,
                },
              ].map(({ key, label, value }) => (
                <label
                  key={key}
                  className="flex flex-col gap-1 text-sm font-medium"
                >
                  {label}
                  <input
                    type="date"
                    name={`${term}:${key}`}
                    required
                    defaultValue={value}
                    className={inputClass}
                  />
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={isPending} className={primaryClass}>
          {isPending ? "Saving…" : "Save dates"}
        </button>
        <SaveMessage state={state} />
      </div>
    </form>
  );
}
