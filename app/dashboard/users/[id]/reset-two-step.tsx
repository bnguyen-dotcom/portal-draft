"use client";

import { useState, useTransition } from "react";
import { SaveMessage } from "../access-fields";
import { resetTwoStep, type SaveState } from "../actions";

/** Unlinks someone's authenticator app, for when they've lost their phone. */
export default function ResetTwoStep({
  id,
  name,
  isSetUp,
}: {
  id: string;
  name: string;
  isSetUp: boolean;
}) {
  const [state, setState] = useState<SaveState>(null);
  const [isPending, startTransition] = useTransition();

  // After a reset it's no longer set up, but the message should stay.
  if (!isSetUp && !state) return null;

  function handleClick() {
    if (
      !window.confirm(
        `Reset two-step sign-in for ${name}? Only do this if you're sure it's really them asking.`,
      )
    ) {
      return;
    }
    startTransition(async () => {
      const result = await resetTwoStep(id).catch(() => ({
        message: "Couldn't reset it. Please try again.",
        isError: true,
      }));
      setState(result);
    });
  }

  return (
    <section className="mt-6 max-w-2xl rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <h3 className="font-semibold">Two-step sign-in</h3>
      <p className="mt-1 mb-4 text-sm text-zinc-600 dark:text-zinc-400">
        If they lost their phone, reset this. They&apos;ll be signed out, and
        will link a new app the next time they sign in.
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={handleClick}
          disabled={isPending || !isSetUp}
          className="h-10 cursor-pointer rounded-lg border border-red-600 px-4 text-sm font-medium text-red-600 hover:bg-red-50 focus-visible:outline-2 focus-visible:outline-red-600 disabled:cursor-default disabled:opacity-60 dark:border-red-400 dark:text-red-400 dark:hover:bg-red-950"
        >
          {isPending ? "Resetting…" : "Reset two-step sign-in"}
        </button>
        <SaveMessage state={state} />
      </div>
    </section>
  );
}
