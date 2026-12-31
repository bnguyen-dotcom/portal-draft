import { NextResponse, type NextRequest } from "next/server";
import { canSeeStudent, logAccess } from "../../../lib/access";
import { query } from "../../../lib/db";
import { createDownloadUrl, documentKey } from "../../../lib/documents";
import { can, getUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";

/** Checks the session, then sends the browser to a short-lived S3 link. */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/dashboard/documents/[id]">,
) {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });

  const { id } = await params;
  if (!isUuid(id)) return new NextResponse("Not found", { status: 404 });

  try {
    const { rows } = await query<{ student_uuid: string; file_name: string }>(
      `SELECT student_uuid, file_name FROM public.student_documents
       WHERE document_id = $1`,
      [id],
    );
    // The same answer either way, so it doesn't reveal what exists.
    if (
      rows.length === 0 ||
      !can(user, "documents") ||
      !(await canSeeStudent(user, rows[0].student_uuid))
    ) {
      return new NextResponse("Not found", { status: 404 });
    }

    const url = await createDownloadUrl(
      documentKey(rows[0].student_uuid, id),
      rows[0].file_name,
    );
    await logAccess(user, "Downloaded document", {
      studentId: rows[0].student_uuid,
      detail: rows[0].file_name,
    });
    return NextResponse.redirect(url, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Downloading a document failed:", (error as Error).name);
    return new NextResponse("Couldn't open this document.", { status: 500 });
  }
}
