import { startTransition, useActionState, useState } from "react";
import type { SaveState } from "../actions";

type Change = { student: string; value: string; old: string };

/**
 * Keeps what someone typed for each student on top of the saved values. It
 * saves only what differs, along with what it was, so two people working on
 * the same list don't undo each other's changes.
 */
export function useEdits(
  saved: { id: string; value: string }[],
  save: (changes: Change[]) => Promise<SaveState>,
) {
  const [edits, setEdits] = useState<Record<string, string>>({});
  const changes = saved.flatMap(({ id, value: old }) => {
    const value = (edits[id] ?? old).trim();
    return value === old ? [] : [{ student: id, value, old }];
  });
  const [state, action, isPending] = useActionState(async () => {
    const result = await save(changes).catch(() => ({
      message: "Couldn't save. Please try again.",
      isError: true,
    }));
    if (!result?.isError) startTransition(() => setEdits({}));
    return result;
  }, null);
  return {
    edits,
    edit: (values: Record<string, string>) =>
      setEdits((current) => ({ ...current, ...values })),
    count: changes.length,
    state,
    action,
    isPending,
  };
}
