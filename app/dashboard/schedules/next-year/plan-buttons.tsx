"use client";

import { startTransition, useActionState } from "react";
import { submitTo } from "../../../submit-form";
import type { SaveState } from "../../grades/actions";
import { inputClass, primaryClass, secondaryClass } from "../../grades/styles";
import { SaveMessage } from "../../users/access-fields";
import { Field, type Save, SaveForm } from "../manage-forms";

/** A button that does one thing. With `confirm`, it asks first. */
export function PlanButton({
  run,
  label,
  busy,
  confirm,
  isMain = false,
  isDisabled = false,
}: {
  run: () => Promise<SaveState>;
  label: string;
  busy: string;
  confirm?: string;
  isMain?: boolean;
  isDisabled?: boolean;
}) {
  const [state, action, isPending] = useActionState<SaveState>(
    () =>
      run().catch(() => ({
        message: "Something went wrong. Reload the page to see where it is.",
        isError: true,
      })),
    null,
  );
  return (
    <form
      onSubmit={submitTo(() => {
        if (confirm && !window.confirm(confirm)) return;
        startTransition(action);
      })}
    >
      <button
        type="submit"
        disabled={isPending || isDisabled}
        className={isMain ? primaryClass : secondaryClass}
      >
        {isPending ? busy : label}
      </button>
      <div className="mt-2 empty:hidden">
        <SaveMessage state={state} />
      </div>
    </form>
  );
}

export function DatesForm({
  save,
  first,
  last,
}: {
  save: Save;
  first: string;
  last: string;
}) {
  return (
    <SaveForm save={save} button="Save dates">
      <Field label="First day of school">
        <input
          type="date"
          name="first"
          required
          defaultValue={first}
          className={inputClass}
        />
      </Field>
      <Field label="Last day of school">
        <input
          type="date"
          name="last"
          required
          defaultValue={last}
          className={inputClass}
        />
      </Field>
    </SaveForm>
  );
}
