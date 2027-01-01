"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { LAST_CHILD, type StudentTab, tabLabels, tabPath } from "./tab-paths";

/** A record's tabs and, for a parent, a way to switch between children. */
export default function StudentNav({
  id,
  tabs,
  family,
  isMain,
  isRecord = true,
}: {
  id: string;
  tabs: StudentTab[];
  family: { id: string; name: string }[];
  /** For families these are the main tabs, so they can move to the side too. */
  isMain: boolean;
  /** False on other pages, where no tab is open and children aren't listed. */
  isRecord?: boolean;
}) {
  const part = usePathname().split("/")[4] ?? "";
  const current = isRecord ? part : null;
  const name =
    family.length > 1 && family.find((child) => child.id === id)?.name;

  useEffect(() => {
    if (!isRecord || !isMain) return;
    // So the tabs stay with this child on Messages and Settings.
    document.cookie = `${LAST_CHILD}=${id}; path=/dashboard; samesite=lax`;
  }, [id, isRecord, isMain]);

  return (
    <>
      {isRecord && family.length > 1 && (
        <nav aria-label="Your children" className="mt-6">
          <ul className="flex flex-wrap gap-2">
            {family.map((child) => (
              <li key={child.id}>
                <Link
                  // Stays on the same tab.
                  href={tabPath(child.id, part)}
                  aria-current={child.id === id ? "true" : undefined}
                  className={`flex h-9 items-center rounded-full border px-4 text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                    child.id === id
                      ? "border-blue-600 bg-blue-600 text-white"
                      : "border-zinc-300 bg-white hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
                  }`}
                >
                  {child.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      <nav
        aria-label="Student record"
        className={`${isRecord ? "mt-6" : "mb-8"} overflow-x-auto border-b border-zinc-300 dark:border-zinc-800 ${isMain ? "family-tabs" : ""}`}
      >
        {isMain && name && (
          <p
            className={`family-name px-2 text-sm font-semibold sm:px-4 ${isRecord ? "hidden" : ""}`}
          >
            {name}
          </p>
        )}
        <ul className="flex sm:gap-1">
          {tabs.map((tab) => (
            <li key={tab}>
              <Link
                href={tabPath(id, tab)}
                aria-current={tab === current ? "page" : undefined}
                className={`flex h-11 items-center border-b-2 px-2 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 sm:px-4 ${
                  tab === current
                    ? "border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400"
                    : "border-transparent text-zinc-600 hover:border-zinc-400 hover:text-zinc-950 dark:text-zinc-400 dark:hover:border-zinc-600 dark:hover:text-zinc-50"
                }`}
              >
                {tabLabels[tab]}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </>
  );
}
