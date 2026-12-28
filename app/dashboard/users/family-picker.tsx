"use client";

import { useState, useTransition } from "react";
import { searchFamily } from "./actions";
import type { FamilyChoice } from "./data";
import PickedList from "./picked-list";

const text = {
  student: {
    name: "students",
    label: "Student",
    hint: "Search by the student's name or ID.",
  },
  parent: {
    name: "guardians",
    label: "Children",
    hint: "Search by the parent's or child's name, or the child's ID. Add the parent once for each child.",
  },
};

/** Searches for the student, or a parent's guardian entries, to link. */
export default function FamilyPicker({
  group,
  initial,
}: {
  group: "student" | "parent";
  initial: FamilyChoice[];
}) {
  const [picked, setPicked] = useState(initial);
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<FamilyChoice[] | null>(null);
  const [message, setMessage] = useState("");
  const [isPending, startTransition] = useTransition();
  const { name, label, hint } = text[group];

  const find = () => {
    if (!search.trim()) return;
    startTransition(async () => {
      const found = await searchFamily(group, search).catch(() => null);
      setResults(found);
      setMessage(
        !found
          ? "Couldn't search. Please try again."
          : found.length === 0
            ? "No matches."
            : found.length === 20
              ? "Showing the first 20. Add more to your search to narrow it down."
              : "",
      );
    });
  };

  const pick = (choice: FamilyChoice) => {
    // A student account belongs to one student.
    setPicked(group === "student" ? [choice] : [...picked, choice]);
    setResults(null);
    setMessage("");
    setSearch("");
  };

  return (
    <div className="flex flex-col gap-2 text-sm">
      <label htmlFor="family-search" className="font-medium">
        {label}
      </label>
      <PickedList
        name={name}
        picked={picked}
        onRemove={(value) =>
          setPicked(picked.filter((item) => item.value !== value))
        }
      />
      {picked
        .filter((item) => !item.canView)
        .map((item) => (
          <p key={item.value} className="text-amber-700 dark:text-amber-400">
            {item.label} is no longer allowed to view records ({item.place}), so
            this account can&apos;t see them.
          </p>
        ))}
      <div className="flex gap-2">
        <input
          id="family-search"
          type="search"
          autoComplete="off"
          aria-describedby="family-search-hint"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          onKeyDown={(event) => {
            // Enter searches here, rather than sending the whole form.
            if (event.key !== "Enter") return;
            event.preventDefault();
            find();
          }}
          className="h-10 min-w-0 flex-1 rounded-lg border border-zinc-400 bg-transparent px-3 text-base outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/30 dark:border-zinc-600"
        />
        <button
          type="button"
          onClick={find}
          disabled={isPending}
          className="h-10 cursor-pointer rounded-lg border border-zinc-300 px-4 font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-60 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          {isPending ? "Searching…" : "Search"}
        </button>
      </div>
      <p id="family-search-hint" className="text-zinc-600 dark:text-zinc-400">
        {hint}
      </p>
      <p role="status" className="empty:hidden">
        {message}
      </p>
      {results && results.length > 0 && (
        <ul className="max-h-72 divide-y divide-zinc-200 overflow-y-auto rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {results.map((choice) => {
            const isPicked = picked.some((item) => item.value === choice.value);
            return (
              <li key={choice.value}>
                <button
                  type="button"
                  disabled={isPicked || !choice.canView}
                  onClick={() => pick(choice)}
                  className="w-full cursor-pointer px-3 py-2 text-left hover:bg-zinc-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 disabled:cursor-default disabled:bg-transparent dark:hover:bg-zinc-900"
                >
                  <span className="font-medium">{choice.label}</span>
                  <span className="block text-zinc-600 dark:text-zinc-400">
                    {choice.place}
                  </span>
                  {isPicked && <span className="block">Already added</span>}
                  {!choice.canView && (
                    <span className="block text-amber-700 dark:text-amber-400">
                      Not allowed to view this student&apos;s records
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
