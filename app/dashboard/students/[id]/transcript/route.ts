import { NextResponse, type NextRequest } from "next/server";
import { canSeeStudent, logAccess } from "../../../../lib/access";
import { today } from "../../../../lib/school-calendar";
import { can, getUser } from "../../../../lib/session";
import { buildTranscript } from "./transcript";

const message = (text: string, status: number) =>
  new NextResponse(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

/** Downloads a student's unofficial transcript as a PDF. */
export async function GET(
  _request: NextRequest,
  { params }: RouteContext<"/dashboard/students/[id]/transcript">,
) {
  const user = await getUser();
  if (!user) return message("Please sign in.", 401);

  const { id } = await params;
  try {
    if (!can(user, "transcripts") || !(await canSeeStudent(user, id))) {
      return message("Not found", 404);
    }
    const day = today();
    const pdf = await buildTranscript(id, day);
    if (!pdf) return message("There are no high school classes yet.", 404);
    await logAccess(user, "Downloaded unofficial transcript", {
      studentId: id,
    });
    return new NextResponse(pdf as BodyInit, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="unofficial-transcript-${day}.pdf"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    console.error(
      "Building a transcript failed:",
      (error as { code?: string }).code ?? (error as Error).name,
    );
    return message("Couldn't make the transcript. Please try again later.", 500);
  }
}
