import { type NextRequest, NextResponse } from "next/server";
import { logAccess } from "../../../../../lib/access";
import {
  absenceFileKey,
  createDownloadUrl,
} from "../../../../../lib/documents";
import { getUser } from "../../../../../lib/session";
import { isUuid } from "../../../../../lib/uuid";
import { findAbsenceFile } from "../../data";

/** Checks the session, then sends the browser to a short-lived S3 link. */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/dashboard/attendance/absences/files/[id]">,
) {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });

  const { id } = await params;
  // The same answer either way, so it doesn't reveal what exists.
  const notFound = () => new NextResponse("Not found", { status: 404 });
  if (!isUuid(id)) return notFound();
  try {
    const file = await findAbsenceFile(user, id);
    if (!file) return notFound();
    const url = await createDownloadUrl(
      absenceFileKey(file.uploaded_by, id),
      file.file_name,
    );
    await logAccess(user, "Downloaded absence note", {
      studentId: file.student_uuid,
    });
    return NextResponse.redirect(url, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Opening an absence note failed:", (error as Error).name);
    return new NextResponse("Couldn't open this file.", { status: 500 });
  }
}
