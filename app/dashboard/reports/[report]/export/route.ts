import { NextResponse, type NextRequest } from "next/server";
import { logAccess } from "../../../../lib/access";
import { createPdf } from "../../../../lib/pdf";
import { getUser } from "../../../../lib/session";
import { createXlsx } from "../../../../lib/xlsx";
import { isReportId, reportOf } from "../../catalog";
import { canSeeReport, loadChoices } from "../../data";
import { addToPdf, exportedBy, prepareReport } from "../../export-report";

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
    const [prepared, by] = await Promise.all([
      prepareReport(user, id, search, choices),
      exportedBy(user),
    ]);
    const { title } = reportOf(id);
    const { about, columns, options, rows } = prepared;

    let body: Uint8Array;
    if (format === "xlsx") {
      body = createXlsx(
        [...about, by],
        columns,
        rows.map((row) =>
          row.map((value) =>
            typeof value === "number" ? Math.round(value * 10) / 10 : value,
          ),
        ),
      );
    } else {
      const pdf = await createPdf({
        title,
        subtitle: [...about.slice(1), by],
        footer: `Portal · ${by}`,
        landscape: true,
      });
      addToPdf(pdf, prepared);
      body = await pdf.save();
    }
    await logAccess(user, "Downloaded report", {
      detail: `${title} (${format === "pdf" ? "PDF" : "Excel"}): ${about[1]}`,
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
