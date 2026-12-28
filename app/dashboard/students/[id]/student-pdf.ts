import { NextResponse } from "next/server";
import { query } from "../../../lib/db";
import { createPdf } from "../../../lib/pdf";

export const message = (text: string, status: number) =>
  new NextResponse(text, {
    status,
    headers: { "Content-Type": "text/plain; charset=utf-8" },
  });

export const sendPdf = (pdf: Uint8Array, name: string) =>
  new NextResponse(pdf as BodyInit, {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${name}.pdf"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });

/**
 * Starts a PDF headed with a student's name, number and district, or returns
 * null if there's no such student. Check access before calling it.
 */
export async function startStudentPdf(
  id: string,
  {
    title,
    lines,
    today,
    label,
    watermark,
  }: {
    title: string;
    /** Printed under the student's name. */
    lines: string[];
    today: string;
    /** Starts the footer. */
    label?: string;
    watermark?: string;
  },
) {
  const { rows } = await query<{
    name: string;
    local_id: string | null;
    district_name: string;
    state_code: string | null;
  }>(
    `SELECT concat_ws(' ', s.first_name, s.middle_name, s.last_name) AS name,
       s.local_id, d.district_name, d.state_code
     FROM public.students s JOIN public.districts d USING (district_id)
     WHERE s.id = $1`,
    [id],
  );
  if (rows.length === 0) return null;
  const [{ name, local_id, district_name, state_code }] = rows;
  return createPdf({
    title,
    subtitle: [
      local_id ? `${name} · Student number ${local_id}` : name,
      ...lines,
      district_name,
    ],
    footer: [
      label,
      // No county has code 99, so the sample data uses it.
      state_code?.startsWith("99") && "SAMPLE DATA",
      "Confidential student information",
      `Made ${today}`,
    ]
      .filter(Boolean)
      .join(" · "),
    watermark,
  });
}
