"use client";

import { useState } from "react";
import { boxClass, mutedClass, primaryClass } from "../../grades/styles";

export type Section = {
  title: string;
  hint?: string;
  items: {
    /** "card:12" for one on the dashboard, or "report:gpa". */
    value: string;
    title: string;
    detail: string;
  }[];
};

/** Asks for the PDF and saves it, or says what went wrong. */
async function download(values: string[]) {
  const params = new URLSearchParams(
    values.map((value) => {
      const [kind, id] = value.split(":");
      return [kind, id];
    }),
  );
  const response = await fetch(`/dashboard/reports/pdf?${params}`);
  // Someone whose session ended is sent to the sign-in page.
  const isPdf =
    response.headers.get("Content-Type")?.startsWith("application/pdf") ??
    false;
  if (!response.ok || !isPdf) throw new Error();
  const name = /filename="([^"]+)"/.exec(
    response.headers.get("Content-Disposition") ?? "",
  )?.[1];
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = name ?? "reports.pdf";
  link.click();
  // Leave the browser time to start saving it.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export default function ExportForm({
  sections,
  first,
}: {
  sections: Section[];
  /** Already ticked. */
  first: string[];
}) {
  const all = new Set(
    sections.flatMap(({ items }) => items.map(({ value }) => value)),
  );
  const [chosen, setChosen] = useState<ReadonlySet<string>>(
    () => new Set(first.filter((value) => all.has(value))),
  );
  const [state, setState] = useState<"ready" | "working" | "done" | "failed">(
    "ready",
  );
  const count = chosen.size;
  const isWorking = state === "working";

  function choose(values: string[], isOn: boolean) {
    const next = new Set(chosen);
    for (const value of values) {
      if (isOn) next.add(value);
      else next.delete(value);
    }
    setChosen(next);
    setState("ready");
  }

  return (
    <form
      onSubmit={async (event) => {
        event.preventDefault();
        setState("working");
        try {
          // In the order they're listed, not the order they were ticked.
          await download([...all].filter((value) => chosen.has(value)));
          setState("done");
        } catch {
          setState("failed");
        }
      }}
    >
      <div className="flex flex-col gap-6">
        {sections.map(({ title, hint, items }) => {
          const values = items.map(({ value }) => value);
          return (
            <fieldset key={title} className={`min-w-0 p-5 ${boxClass}`}>
              <legend className="sr-only">{title}</legend>
              <div className="mb-3 flex flex-wrap items-baseline justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold">{title}</h2>
                  {hint && <p className={mutedClass}>{hint}</p>}
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={values.every((value) => chosen.has(value))}
                    onChange={(event) => choose(values, event.target.checked)}
                    aria-label={`Select all: ${title}`}
                    className="size-4 accent-blue-600"
                  />
                  Select all
                </label>
              </div>
              <ul className="grid gap-2 sm:grid-cols-2">
                {items.map(({ value, title: name, detail }) => (
                  <li key={value}>
                    <label className="flex h-full cursor-pointer items-start gap-3 rounded-lg border border-zinc-200 p-3 hover:bg-zinc-50 has-checked:border-blue-600 has-checked:bg-blue-50 dark:border-zinc-800 dark:hover:bg-zinc-900 dark:has-checked:border-blue-400 dark:has-checked:bg-blue-950">
                      <input
                        type="checkbox"
                        checked={chosen.has(value)}
                        onChange={(event) =>
                          choose([value], event.target.checked)
                        }
                        className="mt-1 size-4 shrink-0 accent-blue-600"
                      />
                      <span className="min-w-0">
                        <span className="block font-medium break-words">
                          {name}
                        </span>
                        <span className={`block ${mutedClass}`}>{detail}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          );
        })}
      </div>
      <div
        className={`sticky bottom-0 mt-4 flex flex-wrap items-center gap-4 p-4 shadow-lg ${boxClass}`}
      >
        <button
          type="submit"
          disabled={count === 0 || isWorking}
          className={primaryClass}
        >
          {isWorking
            ? "Making your PDF…"
            : `Download PDF (${count} ${count === 1 ? "report" : "reports"})`}
        </button>
        <p
          role="status"
          className={`text-sm ${state === "failed" ? "text-red-600 dark:text-red-400" : "text-green-700 dark:text-green-400"}`}
        >
          {state === "failed" && "Couldn't make the PDF. Please try again."}
          {state === "done" && "Your PDF is in your downloads."}
        </p>
      </div>
    </form>
  );
}
