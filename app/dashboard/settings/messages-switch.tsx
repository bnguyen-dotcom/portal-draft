"use client";

import { useActionState } from "react";
import { submitTo } from "../../submit-form";
import type { SaveState } from "../grades/actions";
import { primaryClass, secondaryClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { setMessagesOn } from "./actions";

/** Turns messages on or off for the whole portal. Only for admins. */
export default function MessagesSwitch({ isOn }: { isOn: boolean }) {
  const [state, action, isPending] = useActionState<SaveState>(
    () => setMessagesOn(!isOn),
    null,
  );
  return (
    <form
      onSubmit={submitTo(() => action())}
      className="flex flex-wrap items-center gap-4"
    >
      <button
        type="submit"
        disabled={isPending}
        className={isOn ? secondaryClass : primaryClass}
      >
        {isPending
          ? "Saving…"
          : isOn
            ? "Turn off messages"
            : "Turn on messages"}
      </button>
      <SaveMessage state={state} />
    </form>
  );
}
