import Link from "next/link";
import type { ReactNode } from "react";
import { boxClass, primaryClass } from "../grades/styles";
import { type Box, boxes } from "./data";
import Icon from "./icons";
import UnreadCount from "./unread-count";

const boxNames = Object.keys(boxes) as Box[];

/** The mail window: folders at the side, and what's open next to them. */
export default function MailWindow({
  current,
  children,
}: {
  /** The folder that's open, if one is. */
  current?: Box;
  children: ReactNode;
}) {
  return (
    <div
      className={`flex flex-col overflow-hidden shadow-sm md:min-h-[36rem] md:flex-row ${boxClass}`}
    >
      <div className="shrink-0 border-b border-zinc-200 bg-zinc-50 p-3 md:w-52 md:border-r md:border-b-0 dark:border-zinc-800 dark:bg-zinc-900/50">
        <Link
          href="/dashboard/messages/new"
          className={`flex items-center justify-center gap-2 ${primaryClass}`}
        >
          <Icon name="write" />
          New message
        </Link>
        <nav aria-label="Folders" className="mt-3">
          <ul className="flex gap-1 md:flex-col">
            {boxNames.map((name) => (
              <li key={name} className="flex-1">
                <Link
                  href={`/dashboard/messages${name === "inbox" ? "" : `?box=${name}`}`}
                  aria-current={name === current ? "page" : undefined}
                  className={`flex h-10 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 md:justify-start ${
                    name === current
                      ? "bg-blue-100 text-blue-900 dark:bg-blue-950 dark:text-blue-100"
                      : "hover:bg-zinc-200 dark:hover:bg-zinc-800"
                  }`}
                >
                  <Icon name={name} className="hidden size-4 sm:block" />
                  {boxes[name]}
                  {name === "inbox" && <UnreadCount />}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
      <div className="flex min-w-0 flex-1 flex-col p-4 sm:p-5">{children}</div>
    </div>
  );
}
