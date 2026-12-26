"use client";

import { useActionState, useState } from "react";
import { login } from "./actions";

const inputClass =
  "h-11 w-full rounded-lg border border-zinc-400 bg-transparent px-3 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600";

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);

  const [state, formAction, pending] = useActionState(login, {
    error: "",
    username: "",
  });

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="username" className="text-sm font-medium">
          Username
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
          defaultValue={state.username}
          autoCapitalize="none"
          spellCheck={false}
          required
          className={inputClass}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="password" className="text-sm font-medium">
          Password
        </label>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            className={`${inputClass} pr-16`}
          />
          <button
            type="button"
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword(!showPassword)}
            className="absolute inset-y-0 right-0 cursor-pointer rounded-lg px-3 text-sm font-medium text-zinc-600 hover:text-foreground focus-visible:outline-2 focus-visible:outline-blue-600 dark:text-zinc-400"
          >
            {showPassword ? "Hide" : "Show"}
          </button>
        </div>
      </div>

      <p
        aria-live="polite"
        className="text-sm text-red-600 empty:hidden dark:text-red-400"
      >
        {state.error}
      </p>

      <button
        type="submit"
        disabled={pending}
        className="h-11 cursor-pointer rounded-lg bg-blue-600 font-medium text-white transition-colors hover:bg-blue-700 disabled:cursor-default disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
