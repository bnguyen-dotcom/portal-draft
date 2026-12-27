"use client";

import { useState, useTransition } from "react";
import { deleteDocument } from "./document-actions";

export default function DeleteDocumentButton({
  documentId,
  fileName,
}: {
  documentId: string;
  fileName: string;
}) {
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);

  function handleClick() {
    if (!window.confirm(`Delete ${fileName}? This can't be undone.`)) return;
    startTransition(async () => {
      const deleted = await deleteDocument(documentId).catch(() => false);
      setFailed(!deleted);
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={pending}
      aria-label={`Delete ${fileName}`}
      className="cursor-pointer text-sm font-medium text-red-600 hover:underline disabled:opacity-60 dark:text-red-400"
    >
      {pending ? "Deleting…" : failed ? "Couldn't delete. Retry" : "Delete"}
    </button>
  );
}
