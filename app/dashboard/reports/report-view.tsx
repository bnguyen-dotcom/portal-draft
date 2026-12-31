"use client";

import { useState, useTransition } from "react";
import { linkClass, mutedClass } from "../grades/styles";
import DataTable from "../lists/data-table";
import { loadStudents } from "./actions";
import { type ReportId, reportOf } from "./catalog";
import Chart from "./chart";
import { insightFor } from "./insight";
import { dimensionLabel, type Options, optionsQuery } from "./options";
import PeopleList from "./people-list";
import { isEmpty, type Person, type Result } from "./result";
import { formatValue, type Spot } from "./shapes";

/** Why some reports are empty for elementary classes. */
const emptyNotes: Partial<Record<ReportId, string>> = {
  "df-rates":
    "There are no letter grades to show for these choices. Elementary classes are graded from 1 to 4 instead.",
  "absence-heat":
    "There's nothing to show for these choices. Only grades 6 to 12 have class periods.",
  tardies:
    "There's nothing to show for these choices. Only grades 6 to 12 have class periods.",
};

type Behind = { title: string; people: Person[] | null };

function Numbers({ id, options, result }: Props) {
  const { measure } = reportOf(id);
  return (
    <DataTable
      inCard
      columns={[
        { key: "cat", label: dimensionLabel(options.by) || "Group" },
        ...result.series.map(({ key, label }) => ({
          key,
          label,
          type: "number" as const,
        })),
      ]}
      rows={result.cats.map(({ key, label }, c) => ({
        id: key,
        order: [c],
        values: [label, ...result.cells.map((row) => row[c].value)],
        cells: [
          label,
          ...result.cells.map((row) =>
            row[c].isHidden ? "*" : formatValue(row[c].value, measure),
          ),
        ],
      }))}
    />
  );
}

type Props = { id: ReportId; options: Options; result: Result };

/** A chart with what it says, its numbers, and the students behind it. */
export default function ReportView({
  isCard = false,
  ...props
}: Props & { isCard?: boolean }) {
  const { id, options, result } = props;
  const [showsNumbers, setShowsNumbers] = useState(false);
  const [behind, setBehind] = useState<Behind | null>(null);
  const [isPending, startTransition] = useTransition();
  const report = reportOf(id);

  if (isEmpty(result)) {
    return (
      <p className="rounded-lg bg-zinc-100 p-4 text-sm dark:bg-zinc-900">
        {emptyNotes[id] ??
          "There's nothing to show for these choices. Either no students match them, or this information hasn't been added to the portal yet."}
      </p>
    );
  }

  const insight = insightFor(id, options, result);
  if (result.people) {
    const people = isCard ? result.people.slice(0, 6) : result.people;
    const left = result.left + result.people.length - people.length;
    return (
      <>
        <p className="mb-3 font-medium">{insight}</p>
        <PeopleList id={id} people={people} isRanked />
        {left > 0 && (
          <p className={`mt-2 ${mutedClass}`}>
            {isCard
              ? `And ${left} more. Open the report to see them.`
              : `And ${left} more. Choose a school or grade to narrow it down.`}
          </p>
        )}
      </>
    );
  }

  function pick([s, c]: Spot) {
    const cat = result.cats[c];
    const series = result.series[s];
    const title = [cat.label, result.series.length > 1 && series.label]
      .filter(Boolean)
      .join(", ");
    startTransition(async () => {
      const people = await loadStudents(
        id,
        optionsQuery(id, options),
        cat.key,
        result.series.length > 1 ? series.key : "",
      ).catch(() => null);
      setBehind({ title, people });
    });
  }

  return (
    <>
      <p className="mb-3 font-medium">{insight}</p>
      <Chart
        id={id}
        options={options}
        result={result}
        onPick={report.behind === "none" ? undefined : pick}
      />
      <div className={`mt-3 flex flex-col gap-1 ${mutedClass}`}>
        {result.hidden > 0 && (
          <p>
            * Hidden, because it&apos;s about 10 or fewer students
            {isCard ? "." : ". You can show small groups in the choices."}
          </p>
        )}
        {result.left > 0 && (
          <p>
            Showing the top {result.cats.length}. {result.left} more are left
            out. Choose a school or grade to narrow it down.
          </p>
        )}
        {!!result.leftSeries && (
          <p>Only the {result.series.length} largest groups are shown.</p>
        )}
      </div>
      <button
        type="button"
        aria-expanded={showsNumbers}
        onClick={() => setShowsNumbers(!showsNumbers)}
        className={`mt-3 cursor-pointer rounded text-sm focus-visible:outline-2 focus-visible:outline-blue-600 ${linkClass}`}
      >
        {showsNumbers ? "Hide the numbers" : "See the numbers as a table"}
      </button>
      {showsNumbers && (
        <div className="mt-3">
          <Numbers {...props} />
        </div>
      )}
      <div aria-live="polite">
        {isPending && <p className="mt-4 text-sm">Finding the students…</p>}
        {!isPending && behind && (
          <section className="mt-5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <div className="mb-3 flex items-baseline justify-between gap-3">
              <h3 className="font-semibold">
                {behind.title}
                {behind.people && (
                  <span className={`font-normal ${mutedClass}`}>
                    {" "}
                    · {behind.people.length}
                    {behind.people.length === 200 && " or more"}{" "}
                    {behind.people.length === 1 ? "student" : "students"}
                    {report.behind === "lowest" && ", lowest first"}
                  </span>
                )}
              </h3>
              <button
                type="button"
                onClick={() => setBehind(null)}
                className={`cursor-pointer rounded text-sm focus-visible:outline-2 focus-visible:outline-blue-600 ${linkClass}`}
              >
                Close
              </button>
            </div>
            {!behind.people ? (
              <p className="text-sm">
                The students in this group can&apos;t be shown.
              </p>
            ) : behind.people.length === 0 ? (
              <p className="text-sm">There are no students to list here.</p>
            ) : (
              <PeopleList id={id} people={behind.people} />
            )}
          </section>
        )}
      </div>
    </>
  );
}
