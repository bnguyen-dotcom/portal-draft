import { type NextRequest, NextResponse } from "next/server";
import { logAccess } from "../../../../lib/access";
import { createDownloadUrl, messageFileKey } from "../../../../lib/documents";
import { can, getUser } from "../../../../lib/session";
import { isUuid } from "../../../../lib/uuid";
import { findMessageFile } from "../../data";

/** Checks the session, then sends the browser to a short-lived S3 link. */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/dashboard/messages/files/[id]">,
) {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });

  const { id } = await params;
  const notFound = () => new NextResponse("Not found", { status: 404 });
  if (!isUuid(id) || !can(user, "messages")) return notFound();

  try {
    const file = await findMessageFile(user, id);
    // The same answer either way, so it doesn't reveal what exists.
    if (!file) return notFound();
    const url = await createDownloadUrl(
      messageFileKey(file.uploaded_by, id),
      file.file_name,
    );
    await logAccess(user, "Downloaded message file");
    return NextResponse.redirect(url, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Opening a message's file failed:", (error as Error).name);
    return new NextResponse("Couldn't open this file.", { status: 500 });
  }
}
