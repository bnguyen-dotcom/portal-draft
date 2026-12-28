import { NextResponse, type NextRequest } from "next/server";
import { canSeeStudent, logAccess } from "../../../../lib/access";
import { loadStudentSummaries } from "../../../../lib/attendance";
import { query } from "../../../../lib/db";
import { reportingPeriods, today } from "../../../../lib/school-calendar";
import { can, getUser } from "../../../../lib/session";
import { loadScope } from "../../scope";
import {
  absenceSummaryReport,
  absenteeismReport,
  adaReport,
  calpadsFile,
  registerReport,
  studentReport,
} from "./reports";

const message = (text: string, status: number) =>
  new NextResponse(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

function send(body: Uint8Array | string, type: string, disposition: string) {
  return new NextResponse(body as BodyInit, {
    headers: {
      "Content-Type": type,
      "Content-Disposition": disposition,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

const fileName = (...parts: string[]) =>
  parts
    .join("-")
    .replace(/[^A-Za-z0-9-]+/g, "-")
    .toLowerCase();

async function buildStudentReport(id: string, today: string) {
  const { rows } = await query<{
    name: string;
    student_id: string;
    district_id: string;
    district_name: string;
    state_code: string | null;
  }>(
    `SELECT s.first_name || ' ' || s.last_name AS name, s.student_id,
       d.district_id, d.district_name, d.state_code
     FROM public.students s JOIN public.districts d USING (district_id)
     WHERE s.id = $1`,
    [id],
  );
  if (rows.length === 0) return null;
  const years = await loadStudentSummaries(id, today);
  return studentReport({ id, ...rows[0], district: rows[0] }, years, today);
}

/** Serves the printable reports and the CALPADS file to signed-in users. */
export async function GET(
  request: NextRequest,
  { params }: RouteContext<"/dashboard/attendance/reports/[report]">,
) {
  const user = await getUser();
  if (!user) return message("Please sign in.", 401);

  const { report } = await params;
  const search = Object.fromEntries(request.nextUrl.searchParams);
  try {
    // One student's attendance is part of their record, not a state report.
    if (report === "student") {
      const id = search.id ?? "";
      if (!can(user, "attendance") || !(await canSeeStudent(user, id))) {
        return message("Not found", 404);
      }
      const pdf = await buildStudentReport(id, today());
      if (!pdf) return message("Not found", 404);
      await logAccess(user, "Opened attendance PDF", { studentId: id });
      return send(
        pdf,
        "application/pdf",
        'inline; filename="student-attendance.pdf"',
      );
    }
    if (!can(user, "reports")) {
      return message("You don't have access to state reports.", 403);
    }

    const scope = await loadScope(user, search);
    if (!scope) return message("There's no school calendar yet.", 404);

    let pdf: Uint8Array | null = null;
    let name = fileName(
      report,
      scope.schoolYear,
      scope.school?.school_name ?? "all-schools",
    );
    if (report === "ada") {
      const period = reportingPeriods.find((item) => item === search.period);
      if (!period) return message("Choose P-1, P-2 or Annual.", 400);
      name = fileName(name, period);
      pdf = await adaReport(scope, period);
    } else if (report === "absence-summary") {
      pdf = await absenceSummaryReport(scope);
    } else if (report === "absenteeism") {
      pdf = await absenteeismReport(scope);
    } else if (report === "register") {
      const { school } = scope;
      if (!school) return message("Choose a school first.", 400);
      name = fileName(name, `grade-${search.grade}`, `month-${search.month}`);
      pdf = await registerReport(
        { ...scope, school },
        String(search.grade),
        Number(search.month),
      );
    } else if (report === "calpads") {
      const result = await calpadsFile(scope, scope.schools);
      if (result.error !== undefined) return message(result.error, 409);
      await logAccess(user, "Downloaded CALPADS file", {
        detail: `${scope.schoolYear}, ${scope.school?.school_name ?? "all schools"}`,
      });
      return send(
        result.file,
        "text/csv; charset=utf-8",
        `attachment; filename="${fileName("stas", scope.schoolYear, scope.school?.school_name ?? "all-schools")}.csv"`,
      );
    } else {
      return message("Not found", 404);
    }

    if (!pdf) return message("There's nothing to report for that choice.", 404);
    await logAccess(user, "Opened state report", { detail: name });
    return send(pdf, "application/pdf", `inline; filename="${name}.pdf"`);
  } catch (error) {
    console.error("Building a report failed:", (error as Error).message);
    return message("Couldn't build this report. Please try again later.", 500);
  }
}
