"use client";

import { useActionState } from "react";
import { enterCode, finishSetup, type TwoStepSetup } from "./actions";
import { FormError, SubmitButton, TextField } from "./form-fields";

const codeField = (
  <TextField
    label="6-digit code"
    name="code"
    inputMode="numeric"
    autoComplete="one-time-code"
    pattern="[0-9 ]{6,8}"
    title="The 6 digits shown in your app"
    autoFocus
  />
);

/** Asks someone who has set up their app for its current code. */
export function CodeForm({
  challenge,
}: {
  challenge: { username: string; session: string };
}) {
  const [error, action, isPending] = useActionState(
    enterCode.bind(null, challenge),
    "",
  );
  return (
    <form action={action} className="flex flex-col gap-5">
      <p className="text-sm">
        Open your authenticator app and enter the code it shows for Portal.
      </p>
      {codeField}
      <FormError>{error}</FormError>
      <SubmitButton disabled={isPending}>
        {isPending ? "Checking…" : "Sign in"}
      </SubmitButton>
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        Lost your phone? Ask your portal admin.
      </p>
    </form>
  );
}

/** Links an authenticator app to the account, then signs the person in. */
export function SetupForm({ setup }: { setup: TwoStepSetup }) {
  const [error, action, isPending] = useActionState(finishSetup, "");
  return (
    <form action={action} className="flex flex-col gap-5">
      <p className="text-sm">
        Your account can see a lot of student records, so it needs a second step
        to sign in: a code from an app on your phone.
      </p>
      <ol className="flex list-decimal flex-col gap-3 pl-5 text-sm">
        <li>
          Install an authenticator app, such as Google Authenticator or
          Microsoft Authenticator.
        </li>
        <li>
          In the app, add an account and scan this code.
          {/* A data URL, so there's nothing for next/image to optimize. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={setup.qr}
            alt="QR code for your authenticator app"
            width={200}
            height={200}
            className="mt-3 rounded-lg bg-white"
          />
          <details className="mt-2">
            <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
              Can&apos;t scan it?
            </summary>
            <p className="mt-2">
              <a
                href={setup.uri}
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                Open your app on this phone
              </a>
              , or type this key into it:
            </p>
            <code className="mt-1 block break-all select-all">
              {setup.secret}
            </code>
          </details>
        </li>
        <li>Enter the code the app shows.</li>
      </ol>
      {codeField}
      <FormError>{error}</FormError>
      <SubmitButton disabled={isPending}>
        {isPending ? "Checking…" : "Turn on and sign in"}
      </SubmitButton>
    </form>
  );
}
