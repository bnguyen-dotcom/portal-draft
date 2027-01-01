"use client";

import { useContext, useTransition } from "react";
import { discardDraft } from "./draft-actions";
import Icon from "./icons";
import { iconButtonClass, NoticeContext } from "./trash";

/** A trash icon for a draft. Unlike messages, these really are deleted. */
export default function DiscardButton({
  draftId,
  subject,
}: {
  draftId: string;
  subject: string;
}) {
  const showNotice = useContext(NoticeContext);
  const [isPending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={isPending}
      title="Discard draft"
      aria-label={`Discard draft: ${subject}`}
      onClick={() => {
        if (!window.confirm("Discard this draft? You can't get it back.")) {
          return;
        }
        startTransition(async () => {
          const isGone = await discardDraft(draftId).catch(() => false);
          showNotice({
            text: isGone
              ? "Draft discarded."
              : "Couldn't discard it. Please try again.",
          });
        });
      }}
      className={iconButtonClass}
    >
      <Icon name="trash" />
    </button>
  );
}
