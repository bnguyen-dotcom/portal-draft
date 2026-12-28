import type { NextRequest } from "next/server";
import { canSeeStudent, logAccess } from "../../../../lib/access";
import { today } from "../../../../lib/school-calendar";
import { can, getUser } from "../../../../lib/session";
import { message, sendPdf } from "../student-pdf";
import { buildReportCard } from "./report-card";

/** Downloads a student's report card as a PDF, for ?year= or the latest. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/dashboard/students/[id]/report-card">,
) {
  const user = await getUser();
  if (!user) return message("Please sign in.", 401);

  const { id } = await params;
  const year = request.nextUrl.searchParams.get("year");
  try {
    if (!can(user, "report_cards") || !(await canSeeStudent(user, id))) {
      return message("Not found", 404);
    }
    if (year !== null && !/^\d{4}-\d{4}$/.test(year)) {
      return message("Choose a school year.", 400);
    }
    const pdf = await buildReportCard(id, {
      year,
      today: today(),
      showAttendance: can(user, "attendance"),
    });
    if (!pdf) return message("There are no classes for that year.", 404);
    await logAccess(user, "Downloaded report card", {
      studentId: id,
      detail: year ?? "Latest year",
    });
    return sendPdf(pdf, `report-card-${year ?? today()}`);
  } catch (error) {
    console.error(
      "Building a report card failed:",
      (error as { code?: string }).code ?? (error as Error).name,
    );
    return message("Couldn't make the report card. Please try again later.", 500);
  }
}
