import { NextResponse, type NextRequest } from "next/server";
import { logAccess } from "../../../../lib/access";
import { createPdf } from "../../../../lib/pdf";
import { today } from "../../../../lib/school-calendar";
import { getUser } from "../../../../lib/session";
import { createXlsx } from "../../../../lib/xlsx";
import { type ChartKind, isReportId, reportOf } from "../../catalog";
import {
  canSeeReport,
  loadChoices,
  runReport,
  settle,
  whoIsIn,
} from "../../data";
import { insightFor } from "../../insight";
import { describeOptions, dimensionLabel, readOptions } from "../../options";
import { isEmpty } from "../../result";
import { draw, formatValue } from "../../shapes";

const types = {
  pdf: "application/pdf",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

/** Downloads a report as an Excel file or a PDF. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/dashboard/reports/[report]/export">,
) {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });
  const { report: id } = await params;
  if (!isReportId(id) || !canSeeReport(user, id)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const search = Object.fromEntries(request.nextUrl.searchParams);
  const format = search.format === "pdf" ? "pdf" : "xlsx";

  try {
    const choices = await loadChoices(user);
    const options = settle(user, id, readOptions(id, search), choices);
    const result = await runReport(user, id, options, choices.years);
    const report = reportOf(id);
    const { measure, unit } = report;
    const { cats, series, cells, people } = result;
    const isPercent = measure === "percent" || measure === "share";
    const day = today();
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
          ...cells.map((row) =>
            row[c].isHidden
              ? "*"
              : row[c].value === null
                ? null
                : format === "pdf"
                  ? row[c].value
                  : Math.round(row[c].value * 10) / 10,
          ),
        ]);

    let body: Uint8Array;
    if (format === "xlsx") {
      body = createXlsx([...about, `Made on ${day}`], columns, rows);
    } else {
      const pdf = await createPdf({
        title: report.title,
        subtitle: about.slice(1),
        footer: `Portal · Made on ${day}`,
        landscape: true,
      });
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
      body = await pdf.save();
    }
    await logAccess(user, "Downloaded report", {
      detail: `${report.title} (${format === "pdf" ? "PDF" : "Excel"}): ${about[1]}`,
    });
    return new NextResponse(Buffer.from(body), {
      headers: {
        "Content-Type": types[format],
        "Content-Disposition": `attachment; filename="${id}-${options.year}.${format}"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Downloading a report failed:", (error as Error).message);
    return new NextResponse("Couldn't make this report.", { status: 500 });
  }
}
