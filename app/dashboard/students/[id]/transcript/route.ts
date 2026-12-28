import type { NextRequest } from "next/server";
import { canSeeStudent, logAccess } from "../../../../lib/access";
import { today } from "../../../../lib/school-calendar";
import { can, getUser } from "../../../../lib/session";
import { message, sendPdf } from "../student-pdf";
import { buildTranscript } from "./transcript";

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
    return sendPdf(pdf, `unofficial-transcript-${day}`);
  } catch (error) {
    console.error(
      "Building a transcript failed:",
      (error as { code?: string }).code ?? (error as Error).name,
    );
    return message("Couldn't make the transcript. Please try again later.", 500);
  }
}
