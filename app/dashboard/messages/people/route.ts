import { type NextRequest, NextResponse } from "next/server";
import { can, getUser } from "../../../lib/session";
import { findContacts } from "../people";

/** People this person can write to, by name. */
export async function GET(request: NextRequest) {
  const user = await getUser();
  if (!user || !can(user, "messages")) {
    return NextResponse.json([], { status: 403 });
  }
  try {
    const text = request.nextUrl.searchParams.get("q") ?? "";
    return NextResponse.json(await findContacts(user, text.slice(0, 100)), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    console.error("Finding people failed:", (error as Error).message);
    return NextResponse.json([], { status: 500 });
  }
}
