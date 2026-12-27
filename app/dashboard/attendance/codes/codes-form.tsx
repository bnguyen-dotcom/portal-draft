"use client";

import { useActionState } from "react";
import type { District, School } from "../../../lib/attendance";
import { saveCodes } from "../actions";

export default function CodesForm({
  district,
  schools,
}: {
  district: District;
  schools: School[];
}) {
  const [state, action, isPending] = useActionState(
    saveCodes.bind(null, district.district_id),
    null,
  );
  const fields = [
    { name: "district", label: district.district_name, code: district.state_code },
    ...schools.map((school) => ({
      name: `school:${school.school_id}`,
      label: school.school_name,
      code: school.state_code,
    })),
  ];
  return (
    <form
      action={action}
      className="mb-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950"
    >
      <div className="flex flex-col gap-3">
        {fields.map(({ name, label, code }) => (
          <label
            key={name}
            className="flex flex-wrap items-center justify-between gap-2 text-sm font-medium"
          >
            {label}
            <input
              // The key shows the saved code after the form resets.
              key={code}
              name={name}
              defaultValue={code ?? ""}
              inputMode="numeric"
              pattern="[0-9]{7}"
              title="7 digits"
              maxLength={7}
              className="h-10 w-32 rounded-lg border border-zinc-400 bg-white px-3 font-normal tabular-nums outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950"
            />
          </label>
        ))}
      </div>
      <div className="mt-6 flex items-center gap-4">
        <button
          type="submit"
          disabled={isPending}
          className="h-11 cursor-pointer rounded-lg bg-blue-600 px-5 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:opacity-60"
        >
          {isPending ? "Saving…" : "Save codes"}
        </button>
        {state && (
          <p
            role={state.isError ? "alert" : "status"}
            className={`text-sm ${state.isError ? "text-red-600 dark:text-red-400" : ""}`}
          >
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
