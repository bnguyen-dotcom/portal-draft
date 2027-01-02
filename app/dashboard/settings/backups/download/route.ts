import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { logAccess } from "../../../../lib/access";
import { getUser } from "../../../../lib/session";
import { streamBackup } from "../data";

/** Downloads every record in the portal. Only for the main admin. */
export async function GET() {
  const user = await getUser();
  if (!user) return new NextResponse("Please sign in.", { status: 401 });
  if (!user.canBackUp) return new NextResponse("Not found", { status: 404 });
  try {
    await logAccess(user, "Downloaded backup");
    const file = await streamBackup();
    const now = new Date()
      .toLocaleString("sv-SE", { timeZone: "America/Los_Angeles" })
      .slice(0, 16)
      .replace(" ", "-")
      .replace(":", "");
    return new NextResponse(Readable.toWeb(file) as ReadableStream, {
      headers: {
        "Content-Type": "application/gzip",
        "Content-Disposition": `attachment; filename="portal-backup-${now}.json.gz"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Downloading a backup failed:", (error as Error).message);
    return new NextResponse("Couldn't make the backup. Please try again.", {
      status: 500,
    });
  }
}
