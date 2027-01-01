"use client";

import { useRouter } from "next/navigation";
import {
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { discardDraft, saveDraft } from "./draft-actions";

const SAVE_AFTER = 1000;
const NEW_MESSAGE = "/dashboard/messages/new";

const read = (form: HTMLFormElement) => JSON.stringify([...new FormData(form)]);

export type DraftStatus = "saving" | "saved" | "failed" | null;

/** Saves a form with a message as a draft, shortly after each change. */
export function useDraft({
  form,
  draftId,
  threadId,
  isSaved,
  state,
}: {
  form: RefObject<HTMLFormElement | null>;
  /** Null to make one up when there's something to save. */
  draftId: string | null;
  threadId: string | null;
  /** Whether it was already a draft. */
  isSaved: boolean;
  /** How sending it went. */
  state: { isError: boolean } | null;
}) {
  const router = useRouter();
  const id = useRef(draftId);
  const lastSaved = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // While it's being sent, and afterwards, it must not become a draft again.
  const isPaused = useRef(false);
  const [status, setStatus] = useState<DraftStatus>(isSaved ? "saved" : null);
  const hasFailed = useRef(false);

  const save = useCallback(
    async (element: HTMLFormElement) => {
      clearTimeout(timer.current);
      const now = read(element);
      if (isPaused.current || now === lastSaved.current) return;
      lastSaved.current = now;
      id.current ??= crypto.randomUUID();
      setStatus("saving");
      const result = await saveDraft(
        id.current,
        threadId,
        new FormData(element),
      ).catch(() => null);
      hasFailed.current = result === null;
      setStatus(result === "empty" ? null : (result ?? "failed"));
      // So reloading the page opens the draft again.
      if (result === "saved" && location.pathname === NEW_MESSAGE) {
        const address = `${NEW_MESSAGE}?draft=${id.current}`;
        if (element.isConnected && !isPaused.current) {
          history.replaceState(null, "", address);
        }
      }
    },
    [threadId],
  );

  function check() {
    const element = form.current;
    if (!element) return;
    clearTimeout(timer.current);
    if (read(element) !== lastSaved.current) {
      timer.current = setTimeout(() => save(element), SAVE_AFTER);
    }
  }

  useEffect(() => {
    const element = form.current;
    if (!element) return;
    lastSaved.current = read(element);
    isPaused.current = false;
    const hasChanged = () =>
      !isPaused.current &&
      (hasFailed.current || read(element) !== lastSaved.current);
    const warn = (event: BeforeUnloadEvent) => {
      if (hasChanged()) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
      // Leaving for another page. That one may already list the drafts.
      if (hasChanged()) save(element).then(() => router.refresh());
    };
  }, [save, router, form]);

  useEffect(() => {
    if (state?.isError) isPaused.current = false;
  }, [state]);
  // People, groups and files change without anyone typing.
  useEffect(() => check());

  return {
    status,
    check,
    /** Call this when it's being sent. */
    pause() {
      isPaused.current = true;
      clearTimeout(timer.current);
    },
    /** Returns whether it's gone. */
    async discard() {
      if (!window.confirm("Discard this draft? You can't get it back.")) {
        return false;
      }
      isPaused.current = true;
      clearTimeout(timer.current);
      const isGone =
        !id.current || (await discardDraft(id.current).catch(() => false));
      if (!isGone) {
        isPaused.current = false;
        setStatus("failed");
      }
      return isGone;
    },
  };
}
