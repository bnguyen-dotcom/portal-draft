import type { createPdf } from "../../lib/pdf";
import { query } from "../../lib/db";
import type { User } from "../../lib/session";
import { type ChartKind, type ReportId, reportOf } from "./catalog";
import { type Choices, runReport, settle, whoIsIn } from "./data";
import { insightFor } from "./insight";
import { describeOptions, dimensionLabel, readOptions } from "./options";
import { isEmpty } from "./result";
import { draw, formatValue } from "./shapes";

/** Who made an export and when, such as "Exported by Ana Diaz on May 3, 2027". */
export async function exportedBy(user: User) {
  const { rows } = await query<{ full_name: string | null }>(
    "SELECT full_name FROM public.portal_users WHERE user_id = $1",
    [user.id],
  );
  const name = rows[0]?.full_name;
  const when = new Intl.DateTimeFormat("en-US", {
    dateStyle: "long",
    timeStyle: "short",
    timeZone: "America/Los_Angeles",
  }).format(new Date());
  return `Exported by ${name ? `${name} (${user.username})` : user.username} on ${when}`;
}

/** Runs a report and turns it into lines about it, columns and rows. */
export async function prepareReport(
  user: User,
  id: ReportId,
  values: Record<string, unknown>,
  choices: Choices,
) {
  const options = settle(user, id, readOptions(id, values), choices);
  const result = await runReport(user, id, options, choices.years);
  const report = reportOf(id);
  const { measure, unit } = report;
  const { cats, series, cells, people } = result;
  const isPercent = measure === "percent" || measure === "share";
  const about = [
    report.title,
    describeOptions(id, options, whoIsIn(user, options, choices)),
    people
      ? "This lists students by name. Don't share it outside the school."
      : result.hidden > 0
        ? "* Hidden, because it's about 10 or fewer students."
        : options.small === "yes" && !report.isOpen
          ? "This may include groups of 10 or fewer students. Don't publish it."
          : "",
    result.left > 0 ? `${result.left} more were left out.` : "",
  ].filter(Boolean);

  const columns = people
    ? [
        "Student",
        "Grade",
        "School",
        id === "credits" ? "Credits earned" : "Missing",
        ...(id === "credits" ? ["Credits needed", "Ahead or behind"] : []),
      ]
    : [
        dimensionLabel(options.by) || "Group",
        ...series.map(({ label }) =>
          label === "All students"
            ? `${isPercent ? "Percent " : ""}${unit}`.replace(/^./, (first) =>
                first.toUpperCase(),
              )
            : isPercent
              ? `${label} (%)`
              : label,
        ),
      ];
  const rows = people
    ? people.map(({ name, grade, school, num, den, place }) => [
        name,
        grade,
        school,
        num,
        ...(id === "credits" ? [den, place] : []),
      ])
    : cats.map(({ label }, c) => [
        label,
        ...cells.map((row) => (row[c].isHidden ? "*" : row[c].value)),
      ]);

  return { id, options, result, about, columns, rows };
}
export type Prepared = Awaited<ReturnType<typeof prepareReport>>;

/** Adds a report's chart and numbers to a PDF, below its title. */
export function addToPdf(
  pdf: Awaited<ReturnType<typeof createPdf>>,
  { id, options, result, columns, rows }: Prepared,
) {
  const report = reportOf(id);
  const { measure } = report;
  const { people } = result;
  if (isEmpty(result)) pdf.paragraph("There's nothing to show.");
  else {
    pdf.paragraph(insightFor(id, options, result));
    if (!people) {
      pdf.chart(
        draw({
          kind: options.kind as ChartKind,
          measure,
          result,
          width: 720,
          color: Number(options.color),
          hasLabels: options.labels !== "no",
          isLevels: id === "caaspp" || id === "elpac",
        }),
      );
    }
    const first = people ? 190 : 200;
    const width = Math.min(130, (720 - first) / (columns.length - 1));
    pdf.table(
      columns.map((label, index) => ({
        label,
        width: index === 0 ? first : width,
        align: index === 0 || people ? "left" : "right",
      })),
      rows.map((row) =>
        row.map((value, index) =>
          typeof value === "number" && index > 0 && !people
            ? formatValue(value, measure)
            : (value ?? "–"),
        ),
      ),
    );
    pdf.paragraph(report.help);
  }
}
