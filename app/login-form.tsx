"use client";

import { useState, type SubmitEvent } from "react";

const inputClass =
  "h-11 w-full rounded-lg border border-zinc-400 bg-transparent px-3 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600";

export default function LoginForm() {
  const [showPassword, setShowPassword] = useState(false);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    // TODO: send the username and password to the backend.
    // const formData = new FormData(event.currentTarget);
  }

  return (
    // method="post" keeps the password out of the URL if the form is
    // submitted before JavaScript has loaded.
    <form method="post" onSubmit={handleSubmit} className="flex flex-col gap-5">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="username" className="text-sm font-medium">
          Username
        </label>
        <input
          id="username"
          name="username"
          type="text"
          autoComplete="username"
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

      <button
        type="submit"
        className="h-11 cursor-pointer rounded-lg bg-blue-600 font-medium text-white transition-colors hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        Sign in
      </button>
    </form>
  );
}
