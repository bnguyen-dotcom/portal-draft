import Link from "next/link";
import type { User } from "../../lib/session";
import { mutedClass } from "../grades/styles";
import DataTable from "../lists/data-table";
import type { Column } from "../lists/table-state";
import DiscardButton from "./discard-button";
import { loadDrafts } from "./drafts";
import { EmptyFolder, FileMark } from "./folder-list";
import { failed, LoadError } from "./frame";

const columns: Column[] = [
  { key: "discard", label: "", plain: true, className: "w-12" },
  { key: "people", label: "To" },
  { key: "subject", label: "Subject", className: "min-w-40" },
  {
    key: "date",
    label: "Saved",
    type: "date",
    className: "sm:whitespace-nowrap",
  },
];

export default async function DraftList({ user }: { user: User }) {
  const drafts = await loadDrafts(user).catch(failed);
  if (!drafts) return <LoadError />;
  if (drafts.length === 0) {
    return (
      <EmptyFolder folder="drafts" headings={["To", "Subject", "Saved"]} />
    );
  }
  return (
    <DataTable
      inCard
      columns={columns}
      rows={drafts.map((draft) => ({
        id: draft.id,
        values: [
          null,
          draft.people,
          `${draft.subject} ${draft.preview}`,
          draft.saved_on,
        ],
        order: [null, draft.people, draft.subject, draft.saved_on],
        cells: [
          <DiscardButton
            key="discard"
            draftId={draft.id}
            subject={draft.subject}
          />,
          draft.people,
          <Link
            key="subject"
            href={draft.href}
            className="block max-w-md hover:underline"
          >
            <span className="block break-words">
              {draft.subject}
              {draft.has_files && <FileMark />}
            </span>
            <span className={`block truncate ${mutedClass}`}>
              {draft.preview}
            </span>
          </Link>,
          draft.saved_at,
        ],
      }))}
    />
  );
}
