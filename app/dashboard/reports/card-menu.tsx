"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import type { SaveState } from "../grades/actions";
import { mutedClass } from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { type CardChange, changeCard, startOver } from "./actions";
import { type ReportId, type Starter, starters } from "./catalog";

const buttonClass =
  "flex h-8 cursor-pointer items-center rounded-lg border border-zinc-300 px-2 text-xs font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:opacity-40 dark:border-zinc-700 dark:hover:bg-zinc-900";

/** Buttons to open, move, resize and remove a report on the dashboard. */
export function CardMenu({
  index,
  count,
  report,
  title,
  isWide,
  href,
}: {
  index: number;
  count: number;
  report: ReportId;
  title: string;
  isWide: boolean;
  href: string;
}) {
  const [state, setState] = useState<SaveState>(null);
  const [isPending, startTransition] = useTransition();
  const change = (kind: CardChange) =>
    startTransition(async () => {
      setState(await changeCard(index, report, kind));
    });
  return (
    <div className="flex flex-wrap items-center gap-1">
      <Link href={href} className={buttonClass}>
        Open
        <span className="sr-only"> {title}</span>
      </Link>
      <button
        type="button"
        aria-label={`Move ${title} earlier`}
        title="Move earlier"
        disabled={isPending || index === 0}
        onClick={() => change("earlier")}
        className={buttonClass}
      >
        ←
      </button>
      <button
        type="button"
        aria-label={`Move ${title} later`}
        title="Move later"
        disabled={isPending || index === count - 1}
        onClick={() => change("later")}
        className={buttonClass}
      >
        →
      </button>
      <button
        type="button"
        disabled={isPending}
        onClick={() => change("resize")}
        aria-label={`Make ${title} ${isWide ? "narrower" : "wider"}`}
        className={`max-lg:hidden ${buttonClass}`}
      >
        {isWide ? "Narrower" : "Wider"}
      </button>
      <button
        type="button"
        disabled={isPending}
        aria-label={`Remove ${title}`}
        onClick={() => {
          if (window.confirm(`Remove "${title}" from your dashboard?`)) {
            change("remove");
          }
        }}
        className={buttonClass}
      >
        Remove
      </button>
      <SaveMessage state={state} />
    </div>
  );
}

/** Replaces the dashboard with the reports that suit a kind of work. */
export function Starters() {
  const [state, setState] = useState<SaveState>(null);
  const [isPending, startTransition] = useTransition();
  return (
    <>
      <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        {(Object.keys(starters) as Starter[]).map((name) => (
          <li key={name}>
            <button
              type="button"
              disabled={isPending}
              onClick={() => {
                const { label } = starters[name];
                if (
                  window.confirm(
                    `Replace your dashboard with the ${label.toLowerCase()} one?`,
                  )
                ) {
                  startTransition(async () => setState(await startOver(name)));
                }
              }}
              className="h-full w-full cursor-pointer rounded-lg border border-zinc-300 p-3 text-left text-sm hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:opacity-60 dark:border-zinc-700 dark:hover:border-blue-400"
            >
              <span className="block font-medium">{starters[name].label}</span>
              <span className={mutedClass}>{starters[name].hint}</span>
            </button>
          </li>
        ))}
      </ul>
      <SaveMessage state={state} />
    </>
  );
}
