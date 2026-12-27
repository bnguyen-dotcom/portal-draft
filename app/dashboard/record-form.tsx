"use client";

import Link from "next/link";
import { useActionState } from "react";
import type { FormState } from "./actions";
import type { Field } from "./forms";

export type Option = { value: string; label: string };

const inputClass =
  "h-11 w-full rounded-lg border border-zinc-400 bg-white px-3 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600 dark:bg-zinc-950";

function FieldInput({
  field,
  options,
  value,
}: {
  field: Field;
  options?: Option[];
  value: string;
}) {
  if (field.type === "checkbox") {
    return (
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          type="checkbox"
          name={field.name}
          defaultChecked={value === "on"}
          className="size-4"
        />
        {field.label}
      </label>
    );
  }

  const hintId = field.hint ? `${field.name}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={field.name} className="text-sm font-medium">
        {field.label}
        {field.required && <span className="text-red-600"> *</span>}
      </label>
      {options ? (
        <select
          id={field.name}
          name={field.name}
          required={field.required}
          defaultValue={value}
          className={inputClass}
        >
          <option value="">Choose…</option>
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      ) : (
        <input
          id={field.name}
          name={field.name}
          type={field.type ?? "text"}
          required={field.required}
          pattern={field.pattern}
          title={field.pattern ? field.hint : undefined}
          maxLength={field.type === "date" ? undefined : 500}
          defaultValue={value}
          autoComplete="off"
          aria-describedby={hintId}
          className={inputClass}
        />
      )}
      {field.hint && (
        <p id={hintId} className="text-xs text-zinc-600 dark:text-zinc-400">
          {field.hint}
        </p>
      )}
    </div>
  );
}

export default function RecordForm({
  action,
  fields,
  options,
  initialValues = {},
  cancelHref,
}: {
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  fields: Field[];
  options: Record<string, Option[]>;
  initialValues?: Record<string, string>;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(action, {
    error: "",
    values: initialValues,
    attempt: 0,
  });

  return (
    <form action={formAction}>
      {/* The new key after a failed save refills every field, including selects. */}
      <div key={state.attempt} className="grid gap-5 sm:grid-cols-2">
        {fields.map((field) => (
          <FieldInput
            key={field.name}
            field={field}
            options={options[field.name]}
            value={state.values[field.name] ?? ""}
          />
        ))}
      </div>
      <p
        aria-live="polite"
        className="mt-5 text-sm text-red-600 empty:hidden dark:text-red-400"
      >
        {state.error}
      </p>
      <div className="mt-6 flex items-center gap-4">
        <button
          type="submit"
          disabled={pending}
          className="h-11 cursor-pointer rounded-lg bg-blue-600 px-6 font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:opacity-60"
        >
          {pending ? "Saving…" : "Save"}
        </button>
        <Link href={cancelHref} className="text-sm font-medium hover:underline">
          Cancel
        </Link>
      </div>
    </form>
  );
}
