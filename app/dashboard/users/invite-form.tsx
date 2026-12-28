"use client";

import { useActionState, useState } from "react";
import { SubmitButton, TextField } from "../../form-fields";
import type { Group } from "../../lib/permissions";
import AccessFields, { SaveMessage } from "./access-fields";
import { invitePerson, type SaveState } from "./actions";
import type { Choice } from "./data";
import { submitTo } from "../../submit-form";

export default function InviteForm(props: {
  schools: Choice[];
  teachers: Choice[];
}) {
  const [group, setGroup] = useState<Group | "">("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [state, action, isPending] = useActionState(
    async (previous: SaveState, formData: FormData) => {
      const result = await invitePerson(previous, formData);
      // Ready for the next person, with the message still showing.
      if (result && !result.isError) {
        setName("");
        setEmail("");
        setGroup("");
      }
      return result;
    },
    null,
  );
  return (
    <form onSubmit={submitTo(action)} className="grid max-w-md gap-4">
      <TextField
        label="Name"
        name="name"
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label="Email"
        name="email"
        type="email"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
        hint="They'll sign in with this, and get a temporary password here."
      />
      <AccessFields group={group} onGroupChange={setGroup} {...props} />
      <SaveMessage state={state} />
      <SubmitButton disabled={isPending}>
        {isPending ? "Inviting…" : "Invite"}
      </SubmitButton>
    </form>
  );
}
