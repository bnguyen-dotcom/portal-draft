"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { login, type LoginState } from "./actions";
import FirstPasswordForm from "./first-password-form";
import { FormError, inputClass, SubmitButton } from "./form-fields";
import { CodeForm, SetupForm } from "./two-step-forms";

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);

  const [state, formAction, pending] = useActionState<LoginState, FormData>(
    login,
    { error: "", username: "" },
  );
  if (state.firstSignIn) {
    return <FirstPasswordForm account={state.firstSignIn} />;
  }
  if (state.challenge) return <CodeForm challenge={state.challenge} />;
  if (state.setup) return <SetupForm setup={state.setup} />;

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

      <FormError>{state.error}</FormError>

      <SubmitButton disabled={pending}>
        {pending ? "Signing in…" : "Sign in"}
      </SubmitButton>
      <Link
        href="/forgot-password"
        className="text-center text-sm font-medium text-blue-600 hover:underline dark:text-blue-400"
      >
        Forgot password?
      </Link>
    </form>
  );
}
