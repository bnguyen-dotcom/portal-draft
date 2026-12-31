"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useActionState, useState, useTransition } from "react";
import { submitTo } from "../../submit-form";
import {
  boxClass,
  inputClass,
  mutedClass,
  primaryClass,
  secondaryClass,
} from "../grades/styles";
import { SaveMessage } from "../users/access-fields";
import { saveReport } from "./actions";
import {
  type ChartKind,
  chartKinds,
  type Dimension,
  dimensions,
  type ReportId,
  reportOf,
} from "./catalog";
import type { Choices } from "./data";
import {
  chartColors,
  type Options,
  optionsQuery,
  studentGroups,
  terms,
} from "./options";

function Choice({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <label className="flex min-w-0 flex-col gap-1 text-sm font-medium">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={`w-full ${inputClass}`}
      >
        {children}
      </select>
    </label>
  );
}

const options = (list: Record<string, string>) =>
  Object.entries(list).map(([value, label]) => (
    <option key={value} value={value}>
      {label}
    </option>
  ));

/** The choices for a report on the left, with the report beside them. */
export default function Builder({
  id,
  choices,
  current,
  by,
  split,
  seesPersonal,
  savedId,
  savedTitle,
  children,
}: {
  id: ReportId;
  choices: Choices;
  current: Options;
  /** The dimensions this person may use. */
  by: Dimension[];
  split: Dimension[];
  seesPersonal: boolean;
  /** Set when they opened a report from their dashboard. */
  savedId: string | null;
  savedTitle: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const report = reportOf(id);
  const [isLoading, startTransition] = useTransition();
  // Shown right away, while the report catches up.
  const [chosen, setChosen] = useState(current);
  const usual = { ...chosen };
  if (usual.year === choices.years[0]) usual.year = "";
  const query = optionsQuery(id, usual);
  const [state, action, isSaving] = useActionState(
    saveReport.bind(null, id, savedId, query),
    null,
  );

  function change(name: keyof Options, value: string) {
    const next = { ...chosen, [name]: value };
    setChosen(next);
    const params = new URLSearchParams(
      optionsQuery(id, {
        ...next,
        year: next.year === choices.years[0] ? "" : next.year,
      }),
    );
    if (savedId) params.set("saved", savedId);
    startTransition(() =>
      router.replace(`/dashboard/reports/${id}?${params}`, { scroll: false }),
    );
  }
  const choose = (name: keyof Options) => ({
    value: chosen[name],
    onChange: (value: string) => change(name, value),
  });
  const isOneColor = ["bars", "columns", "line"].includes(chosen.kind);

  return (
    <div className="mt-6 gap-6 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
      <aside aria-label="Choices" className={`p-5 max-lg:mb-6 ${boxClass}`}>
        <h2 className="mb-3 text-lg font-semibold">Choices</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-1">
          <Choice label="School year" {...choose("year")}>
            {choices.years.map((year) => (
              <option key={year}>{year}</option>
            ))}
          </Choice>
          {choices.schools.length > 1 && (
            <Choice label="School" {...choose("school")}>
              <option value="">All schools</option>
              {choices.schools.map(({ school_id, school_name }) => (
                <option key={school_id} value={school_id}>
                  {school_name}
                </option>
              ))}
            </Choice>
          )}
          {!report.hides && (
            <Choice label="Grade" {...choose("grade")}>
              <option value="">
                {report.highOnly ? "Grades 9 to 12" : "All grades"}
              </option>
              {!report.highOnly && <option value="K">Kindergarten</option>}
              {Array.from({ length: 12 }, (_, index) => index + 1)
                .filter((grade) => !report.highOnly || grade >= 9)
                .map((grade) => (
                  <option key={grade} value={grade}>
                    Grade {grade}
                  </option>
                ))}
            </Choice>
          )}
          {report.usesTerm && (
            <Choice label="Term" {...choose("term")}>
              <option value="">
                {id === "missing" ? "Whole year" : "Latest"}
              </option>
              {options(terms)}
            </Choice>
          )}
          {seesPersonal && report.hides !== "grade and group" && (
            <Choice label="Students" {...choose("group")}>
              <option value="">Everyone</option>
              {options(studentGroups)}
            </Choice>
          )}
          {report.pick && (
            <Choice label={report.pick.label} {...choose("pick")}>
              {options(report.pick.values)}
            </Choice>
          )}
          {by.length > 1 && (
            <Choice label="Show by" {...choose("by")}>
              {by.map((name) => (
                <option key={name} value={name}>
                  {dimensions[name]}
                </option>
              ))}
            </Choice>
          )}
          {split.length > 0 && (
            <Choice label="Compare" {...choose("split")}>
              <option value="none">Nothing</option>
              {split
                .filter((name) => name !== chosen.by)
                .map((name) => (
                  <option key={name} value={name}>
                    {name === "year" ? "With last year" : dimensions[name]}
                  </option>
                ))}
            </Choice>
          )}
          {report.kinds.length > 1 && (
            <Choice label="Chart" {...choose("kind")}>
              {report.kinds.map((kind: ChartKind) => (
                <option key={kind} value={kind}>
                  {chartKinds[kind]}
                </option>
              ))}
            </Choice>
          )}
          {isOneColor && chosen.split === "none" && !report.hasParts && (
            <Choice label="Color" {...choose("color")}>
              {chartColors.map((name, index) => (
                <option key={name} value={index}>
                  {name}
                </option>
              ))}
            </Choice>
          )}
        </div>
        <div className="mt-4 flex flex-col gap-2 text-sm">
          {report.kinds[0] !== "people" && (
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={chosen.labels !== "no"}
                onChange={(event) =>
                  change("labels", event.target.checked ? "" : "no")
                }
                className="size-4 accent-blue-600"
              />
              Numbers on the chart
            </label>
          )}
          {!report.isOpen && report.kinds[0] !== "people" && (
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={chosen.small === "yes"}
                onChange={(event) =>
                  change("small", event.target.checked ? "yes" : "no")
                }
                className="mt-0.5 size-4 accent-blue-600"
              />
              <span>
                Show groups of 10 or fewer
                <span className={`block ${mutedClass}`}>
                  Leave this off for anything you share.
                </span>
              </span>
            </label>
          )}
        </div>
      </aside>

      <div className="min-w-0">
        <section
          aria-label="Report"
          aria-busy={isLoading}
          className={`p-5 transition-opacity ${boxClass} ${isLoading ? "opacity-60" : ""}`}
        >
          {children}
        </section>

        <section className={`mt-6 p-5 ${boxClass}`}>
          <h2 className="mb-3 text-lg font-semibold">Keep or share it</h2>
          <form
            onSubmit={submitTo(action)}
            className="flex flex-wrap items-end gap-3"
          >
            <label className="flex min-w-0 grow flex-col gap-1 text-sm font-medium">
              Name
              <input
                name="title"
                required
                maxLength={80}
                defaultValue={savedTitle}
                className={`w-full ${inputClass}`}
              />
            </label>
            <button type="submit" disabled={isSaving} className={primaryClass}>
              {isSaving
                ? "Saving…"
                : savedId
                  ? "Save changes"
                  : "Add to my dashboard"}
            </button>
            <SaveMessage state={state} />
          </form>
          <div className="mt-4 flex flex-wrap gap-3">
            {(["xlsx", "pdf"] as const).map((format) => (
              <a
                key={format}
                href={`/dashboard/reports/${id}/export?${query}${query && "&"}format=${format}`}
                className={`flex items-center ${secondaryClass}`}
              >
                Download {format === "pdf" ? "PDF" : "Excel"}
              </a>
            ))}
            <Link
              href={`/dashboard/reports/export?choose=${savedId ? `card:${savedId}` : `report:${id}`}`}
              className={`flex items-center ${secondaryClass}`}
            >
              PDF with other reports
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
