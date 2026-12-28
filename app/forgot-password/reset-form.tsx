"use client";

import { useActionState } from "react";
import { resetPassword, type ResetState } from "../actions";
import {
  FormError,
  NewPasswordFields,
  SubmitButton,
  TextField,
} from "../form-fields";

export default function ResetForm() {
  const [state, action, isPending] = useActionState<ResetState, FormData>(
    resetPassword,
    { step: "request", username: "", error: "" },
  );
  if (state.step === "done") {
    return <p role="status">Your password is changed. You can sign in now.</p>;
  }
  return (
    <form key={state.step} action={action} className="flex flex-col gap-5">
      {state.step === "request" ? (
        <TextField
          label="Username"
          name="username"
          defaultValue={state.username}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          hint="We'll email you a code to set a new password."
        />
      ) : (
        <>
          <p role="status" className="text-sm">
            If that account exists, we&apos;ve emailed it a code. It can take a
            few minutes.
          </p>
          <TextField
            label="Code"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
          />
          <NewPasswordFields />
        </>
      )}
      <FormError>{state.error}</FormError>
      <SubmitButton disabled={isPending}>
        {isPending
          ? "Please wait…"
          : state.step === "request"
            ? "Email me a code"
            : "Change password"}
      </SubmitButton>
    </form>
  );
}
