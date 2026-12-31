import { NextResponse, type NextRequest } from "next/server";
import { logAccess } from "../../../lib/access";
import { createPdf } from "../../../lib/pdf";
import { today } from "../../../lib/school-calendar";
import { getUser } from "../../../lib/session";
import { isReportId, type ReportId, reportOf } from "../catalog";
import { canSeeReport, canSeeReports, loadChoices } from "../data";
import {
  addToPdf,
  exportedBy,
  type Prepared,
  prepareReport,
} from "../export-report";
import { loadSaved } from "../saved";

/** How many reports are worked out at once, to go easy on the database. */
const AT_ONCE = 3;

type Item = {
  report: ReportId;
  title: string;
  options: Record<string, unknown>;
};

/**
 * Downloads several reports as one PDF: `card` is a report on the person's own
 * dashboard, with their choices, and `report` is one with the usual choices.
 */
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });
  if (!canSeeReports(user))
    return new NextResponse("Not found", { status: 404 });
  const { searchParams } = request.nextUrl;
  const cards = new Set(searchParams.getAll("card"));
  const ids = [...new Set(searchParams.getAll("report"))];

  try {
    const [saved, choices, by] = await Promise.all([
      cards.size > 0 ? loadSaved(user) : null,
      loadChoices(user),
      exportedBy(user),
    ]);
    const items: Item[] = [
      ...(saved ?? []).filter(({ id }) => id !== null && cards.has(id)),
      ...ids.flatMap((id) =>
        isReportId(id) && canSeeReport(user, id)
          ? [{ report: id, title: reportOf(id).title, options: {} }]
          : [],
      ),
    ];
    if (items.length === 0) {
      return new NextResponse("Choose at least one report.", { status: 400 });
    }

    const prepared: Prepared[] = [];
    for (let index = 0; index < items.length; index += AT_ONCE) {
      prepared.push(
        ...(await Promise.all(
          items
            .slice(index, index + AT_ONCE)
            .map(({ report, options }) =>
              prepareReport(user, report, options, choices),
            ),
        )),
      );
    }

    const headings = items.map(({ title, report }, index) => ({
      title,
      lines: [
        // A report can have another name on someone's dashboard.
        ...(title === reportOf(report).title ? [] : [reportOf(report).title]),
        ...prepared[index].about.slice(1),
        by,
      ],
    }));
    const pdf = await createPdf({
      title: headings[0].title,
      subtitle: headings[0].lines,
      footer: `Portal · ${by}`,
      landscape: true,
    });
    prepared.forEach((report, index) => {
      if (index > 0) pdf.next(headings[index].title, headings[index].lines);
      addToPdf(pdf, report);
    });
    const body = await pdf.save();
    await logAccess(user, "Downloaded report", {
      detail: `${items.map(({ report }) => reportOf(report).title).join(", ")} (PDF)`,
    });
    return new NextResponse(Buffer.from(body), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${
          items.length === 1 ? items[0].report : "reports"
        }-${today()}.pdf"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    console.error("Downloading reports failed:", (error as Error).message);
    return new NextResponse("Couldn't make this PDF.", { status: 500 });
  }
}
