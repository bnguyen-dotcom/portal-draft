import type { Folder } from "./data";
import Icon from "./icons";

const empty: Record<Folder, string> = {
  inbox: "Your inbox is empty.",
  drafts: "You have no drafts. Messages you start are saved here.",
  sent: "You haven't sent anything yet.",
  archived: "Nothing is archived.",
};

/** What a folder shows when there's nothing in it. */
export function EmptyFolder({
  folder,
  headings,
}: {
  folder: Folder;
  headings: [string, string, string];
}) {
  return (
    <div className="flex flex-1 flex-col">
      <div
        aria-hidden="true"
        className="flex border-b border-zinc-200 pb-2 text-sm font-semibold dark:border-zinc-800"
      >
        <span className="w-1/4">{headings[0]}</span>
        <span className="flex-1">{headings[1]}</span>
        <span>{headings[2]}</span>
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
        <Icon
          name={folder}
          className="size-12 text-zinc-400 dark:text-zinc-600"
        />
        <p>{empty[folder]}</p>
      </div>
    </div>
  );
}

/** A paperclip, for messages with files. */
export const FileMark = () => (
  <>
    <Icon name="attach" className="ml-1.5 inline size-3.5 align-baseline" />
    <span className="sr-only"> (has files)</span>
  </>
);
