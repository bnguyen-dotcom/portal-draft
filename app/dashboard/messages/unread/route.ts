import { NextResponse } from "next/server";
import { can, getUser } from "../../../lib/session";
import { countUnread } from "../data";

/** How many conversations have something new, for the number on the tab. */
export async function GET() {
  const user = await getUser();
  if (!user || !can(user, "messages")) {
    return NextResponse.json({ unread: 0 }, { status: 403 });
  }
  try {
    return NextResponse.json(
      { unread: await countUnread(user) },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Counting messages failed:", (error as Error).message);
    return NextResponse.json({ unread: 0 }, { status: 500 });
  }
}
