"use client";

import { useActionState } from "react";
import { submitTo } from "../../submit-form";
import type { SaveState } from "../grades/actions";
import { inputClass, secondaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";

export default function SeatsForm({
  save,
  name,
  seats,
}: {
  save: (previous: SaveState, formData: FormData) => Promise<SaveState>;
  /** Whose seats they are, for screen readers. */
  name: string;
  seats: number | null;
}) {
  const [state, action, isPending] = useActionState(save, null);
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
