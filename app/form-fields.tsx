import type { ComponentProps } from "react";

export const inputClass =
  "h-11 w-full rounded-lg border border-zinc-400 bg-transparent px-3 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600";

export function TextField({
  label,
  hint,
  ...props
}: { label: string; hint?: string } & ComponentProps<"input">) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <input required {...props} className={inputClass} />
      {hint && (
        <span className="font-normal text-zinc-600 dark:text-zinc-400">
          {hint}
        </span>
      )}
    </label>
  );
}

export function NewPasswordFields() {
  return (
    <>
      <TextField
        label="New password"
        name="password"
        type="password"
        autoComplete="new-password"
        minLength={8}
        hint="At least 8 characters, with upper and lower case letters, a number and a symbol"
      />
      <TextField
        label="New password again"
        name="confirm"
        type="password"
        autoComplete="new-password"
      />
    </>
  );
}

export function FormError({ children }: { children: string }) {
  return (
    <p
      aria-live="polite"
      className="text-sm text-red-600 empty:hidden dark:text-red-400"
    >
      {children}
    </p>
  );
}

export function SubmitButton({ children, ...props }: ComponentProps<"button">) {
  return (
    <button
      type="submit"
      {...props}
      className="h-11 cursor-pointer rounded-lg bg-blue-600 px-5 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-default disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
    >
      {children}
    </button>
  );
}
