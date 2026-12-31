import { NextResponse, type NextRequest } from "next/server";
import { logAccess } from "../../../../lib/access";
import { assignmentKey, createDownloadUrl } from "../../../../lib/documents";
import { getUser } from "../../../../lib/session";
import { isUuid } from "../../../../lib/uuid";
import { findFile } from "../../data";

/** Checks the session, then sends the browser to a short-lived S3 link. */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/dashboard/assignments/files/[id]">,
) {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });

  const { id } = await params;
  if (!isUuid(id)) return new NextResponse("Not found", { status: 404 });

  try {
    const file = await findFile(user, id);
    // The same answer either way, so it doesn't reveal what exists.
    if (!file) return new NextResponse("Not found", { status: 404 });

    const { assignment_id, student_uuid, file_name } = file;
    const url = await createDownloadUrl(
      assignmentKey(assignment_id, student_uuid, id),
      file_name,
    );
    await logAccess(user, "Downloaded assignment file", {
      studentId: student_uuid ?? undefined,
      detail: file_name,
    });
    return NextResponse.redirect(url, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Opening an assignment file failed:", (error as Error).name);
    return new NextResponse("Couldn't open this file.", { status: 500 });
  }
}
