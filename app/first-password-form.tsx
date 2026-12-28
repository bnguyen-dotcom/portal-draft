"use client";

import { useActionState } from "react";
import { type LoginState, setFirstPassword } from "./actions";
import {
  FormError,
  NewPasswordFields,
  SubmitButton,
  TextField,
} from "./form-fields";
import { SetupForm } from "./two-step-forms";

const attributeFields: Record<
  string,
  { label: string; type?: string; hint?: string }
> = {
  name: { label: "Your name" },
  email: { label: "Email", type: "email" },
  phone_number: {
    label: "Phone number",
    type: "tel",
    hint: "With the country code, like +15555550123",
  },
};

export default function FirstPasswordForm({
  account,
}: {
  account: NonNullable<LoginState["firstSignIn"]>;
}) {
  const [{ error, setup }, action, isPending] = useActionState(
    setFirstPassword.bind(null, account),
    { error: "" },
  );
  if (setup) return <SetupForm setup={setup} />;
  return (
    <form action={action} className="flex flex-col gap-5">
      <p className="text-sm">
        Welcome! Choose your own password to replace the temporary one.
      </p>
      {account.missing.map((name) => (
        <TextField
          key={name}
          name={`attribute:${name}`}
          {...(attributeFields[name] ?? { label: name })}
        />
      ))}
      <NewPasswordFields />
      <FormError>{error}</FormError>
      <SubmitButton disabled={isPending}>
        {isPending ? "Saving…" : "Save and sign in"}
      </SubmitButton>
    </form>
  );
}
