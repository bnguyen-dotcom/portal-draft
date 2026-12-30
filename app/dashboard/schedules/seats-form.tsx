"use client";

import { useActionState } from "react";
import { submitTo } from "../../submit-form";
import { inputClass, secondaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { saveSeats } from "./actions";

export default function SeatsForm({
  schoolId,
  teacherId,
  name,
  seats,
}: {
  schoolId: string;
  teacherId: string;
  name: string;
  seats: number | null;
}) {
  const [state, action, isPending] = useActionState(
    saveSeats.bind(null, schoolId, teacherId),
    null,
  );
  return (
    <form
      onSubmit={submitTo(action)}
      className="flex flex-wrap items-center gap-2"
    >
      <label className="flex items-center gap-2 text-sm">
        Seats
        <input
          name="seats"
          inputMode="numeric"
          defaultValue={seats ?? ""}
          placeholder="Any"
          aria-label={`Seats for ${name}`}
          className={`w-16 ${inputClass}`}
        />
      </label>
      <button type="submit" disabled={isPending} className={secondaryClass}>
        {isPending ? "Saving…" : "Save"}
      </button>
      <SaveMessage state={state} />
    </form>
  );
}
