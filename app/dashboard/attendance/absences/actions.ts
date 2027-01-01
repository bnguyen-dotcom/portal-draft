"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { canSeeStudent, logAccess, visibleStudents } from "../../../lib/access";
import { excuses, hasPeriods, PERIODS } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import {
  absenceFileKey,
  createUpload,
  getUploadedFile,
} from "../../../lib/documents";
import { today } from "../../../lib/school-calendar";
import { getUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";
import { cleanFileName } from "../../assignments/rules";
import { isDay } from "../../lists/table-state";
import { canReport, canReview } from "./data";
import {
  addDays,
  DAYS_AHEAD,
  DAYS_BACK,
  decisions,
  hasArriving,
  hasLeaving,
  isDecision,
  isPart,
  isReason,
  MAX_NOTE,
  MAX_NOTE_MB,
  MAX_NOTES,
  MAX_REPLY,
  MAX_SPAN,
} from "./rules";

export type Result = { message: string; isError: boolean } | null;

const fail = (message: string): Result => ({ message, isError: true });
const NOT_VALID = "That request isn't valid.";
const NOT_ALLOWED = "You don't have permission to do that.";

const ALREADY =
  "Some of these days have been reported already. To change that, cancel it below, or contact the office if they've checked it.";

const logError = (what: string, error: unknown) =>
  console.error(
    `${what} failed:`,
    (error as { code?: string }).code ?? (error as Error).name,
  );

/** Gives the browser a place to send a doctor's note to. */
export async function startNote(contentType: string) {
  const user = await getUser();
  if (!user || !canReport(user)) return null;
  try {
    const fileId = randomUUID();
    const upload = await createUpload(
      absenceFileKey(user.id, fileId),
      String(contentType || "application/octet-stream").slice(0, 200),
      MAX_NOTE_MB,
    );
    return { fileId, ...upload };
  } catch (error) {
    logError("Starting to upload a note", error);
    return null;
  }
}

/** Tells the office about an absence. `files` were uploaded just before. */
export async function reportAbsence(
  studentId: string,
  files: { fileId: string; name: string }[],
  formData: FormData,
): Promise<Result> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!canReport(user) || !(await canSeeStudent(user, studentId))) {
    return fail(NOT_ALLOWED);
  }

  const read = (name: string) => String(formData.get(name) ?? "").trim();
  const part = read("part");
  const reason = read("reason");
  const note = read("note");
  if (
    !isPart(part) ||
    !Array.isArray(files) ||
    files.length > MAX_NOTES ||
    files.some((file) => !isUuid(String(file?.fileId)))
  ) {
    return fail(NOT_VALID);
  }
  if (!isReason(reason)) return fail("Choose a reason.");
  if (note.length > MAX_NOTE) {
    return fail(`The note can be up to ${MAX_NOTE} characters.`);
  }
  if (reason === "other" && !note) {
    return fail("Tell the office the reason in the note.");
  }
  const first = read("first_day");
  const last = part === "all_day" ? read("last_day") || first : first;
  if (!isDay(first) || !isDay(last)) return fail("Choose the day.");
  if (last < first) return fail("The last day is before the first day.");
  const now = today();
  if (first < addDays(now, -DAYS_BACK)) {
    return fail(
      `You can report the last ${DAYS_BACK} days here. For anything older, contact the school office.`,
    );
  }
  if (last > addDays(now, DAYS_AHEAD)) {
    return fail(`You can report up to ${DAYS_AHEAD} days ahead.`);
  }
  if (last > addDays(first, MAX_SPAN)) {
    return fail("For more than a month away, contact the school office.");
  }
  const leaves = hasLeaving(part) ? read("leaves_at") : "";
  const arrives = hasArriving(part) ? read("arrives_at") : "";
  const isTime = (time: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(time);
  if (
    (hasLeaving(part) && !isTime(leaves)) ||
    (hasArriving(part) && !isTime(arrives))
  ) {
    return fail("Enter the time.");
  }
  if (part === "middle" && arrives <= leaves) {
    return fail("The time they come back is before the time they leave.");
  }

  try {
    const uploaded = await Promise.all(
      files.map(async ({ fileId, name }) => ({
        file_id: fileId,
        file_name: cleanFileName(String(name)),
        ...(await getUploadedFile(absenceFileKey(user.id, fileId))),
      })),
    );
    // One statement, so a report never saves without its files.
    const { rows } = await query<{
      days: number;
      is_known: boolean;
      saved: number;
    }>(
      `WITH days AS (
         SELECT count(DISTINCT d.day)::int AS days
         FROM public.enrollments e
         JOIN public.school_days d ON d.district_id = e.district_id
           AND d.day BETWEEN e.entry_date AND coalesce(e.exit_date, 'infinity')
         WHERE e.student_uuid = $1 AND d.day BETWEEN $3::date AND $4::date
       ), known AS (
         SELECT EXISTS (
           SELECT 1 FROM public.absence_reports
           WHERE student_uuid = $1 AND status NOT IN ('cancelled', 'no_change')
             AND first_day <= $4::date AND last_day >= $3::date) AS is_known
       ), report AS (
         INSERT INTO public.absence_reports
           (student_uuid, reported_by, first_day, last_day, part, leaves_at,
            arrives_at, reason, note)
         SELECT $1, $2, $3::date, $4::date, $5, nullif($6, '')::time,
           nullif($7, '')::time, $8, nullif($9, '')
         FROM days, known WHERE days > 0 AND NOT is_known
         RETURNING report_id
       ), added AS (
         INSERT INTO public.absence_files
           (file_id, report_id, uploaded_by, file_name, content_type, size_bytes)
         SELECT f.file_id, report_id, $2, f.file_name, f."contentType", f.size
         FROM report, jsonb_to_recordset($10::jsonb) AS f(
           file_id uuid, file_name text, "contentType" text, size bigint)
       )
       SELECT days, is_known, (SELECT count(*)::int FROM report) AS saved
       FROM days, known`,
      [
        studentId,
        user.id,
        first,
        last,
        part,
        leaves,
        arrives,
        reason,
        note,
        JSON.stringify(uploaded),
      ],
    );
    const [{ days, is_known, saved }] = rows;
    if (days === 0) return fail("There's no school on those days.");
    if (is_known || saved === 0) return fail(ALREADY);
  } catch (error) {
    if ((error as { code?: string }).code === "23505") return fail(ALREADY);
    logError("Reporting an absence", error);
    return fail("Couldn't send this. Please try again.");
  }
  await logAccess(user, "Reported absence", {
    studentId,
    detail: first === last ? first : `${first} to ${last}`,
  });
  revalidatePath("/dashboard", "layout");
  return { message: "Sent. The school office will check it.", isError: false };
}

/** Takes back a report the office hasn't checked yet. */
export async function cancelReport(reportId: string): Promise<Result> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!canReport(user)) return fail(NOT_ALLOWED);
  if (!isUuid(String(reportId))) return fail(NOT_VALID);
  try {
    const params: unknown[] = [reportId, user.id];
    const { rows } = await query<{ student_uuid: string; first_day: string }>(
      `UPDATE public.absence_reports r SET status = 'cancelled'
       WHERE report_id = $1 AND reported_by = $2 AND status = 'new'
         AND ${visibleStudents(user, "r.student_uuid", params)}
       RETURNING student_uuid, first_day::text`,
      params,
    );
    if (rows.length === 0) {
      return fail("The office has checked this already. Reload the page.");
    }
    await logAccess(user, "Cancelled absence report", {
      studentId: rows[0].student_uuid,
      detail: rows[0].first_day,
    });
  } catch (error) {
    logError("Cancelling an absence report", error);
    return fail("Couldn't cancel this. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return null;
}

/** Saves what the office decided, and the absences that follow from it. */
export async function reviewReport(
  reportId: string,
  _previous: Result,
  formData: FormData,
): Promise<Result> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!canReview(user)) return fail(NOT_ALLOWED);

  const decision = formData.get("decision");
  const excuse = String(formData.get("excuse") ?? "");
  const reply = String(formData.get("reply") ?? "").trim();
  const periods = formData.getAll("period").map(Number).sort();
  if (
    !isUuid(String(reportId)) ||
    !isDecision(decision) ||
    periods.some((period) => !PERIODS.includes(period))
  ) {
    return fail(NOT_VALID);
  }
  if (decision === "excused" && !excuses.includes(excuse)) {
    return fail("Choose the legal reason.");
  }
  if (reply.length > MAX_REPLY) {
    return fail(`The reply can be up to ${MAX_REPLY} characters.`);
  }

  let changed = 0;
  let kept = 0;
  try {
    const params: unknown[] = [reportId];
    const found = await query<{
      student_uuid: string;
      part: string;
      grade: string | null;
    }>(
      `SELECT r.student_uuid, r.part, (
         SELECT e.grade_level FROM public.enrollments e
         WHERE e.student_uuid = r.student_uuid AND e.entry_date <= r.first_day
         ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1) AS grade
       FROM public.absence_reports r WHERE r.report_id = $1
         AND ${visibleStudents(user, "r.student_uuid", params)}`,
      params,
    );
    const report = found.rows[0];
    if (!report) return fail(NOT_ALLOWED);
    const isPartDay = report.part !== "all_day";
    const needsPeriods =
      isPartDay && decision !== "no_change" && hasPeriods(report.grade ?? "");
    if (needsPeriods && periods.length === 0) {
      return fail("Choose the periods missed.");
    }

    // One statement, so the decision and the attendance always agree. Marking
    // the report comes first: if someone else just did, nothing else happens.
    // Days that were saved as something else, such as a suspension, stay.
    const { rows } = await query<{
      done: number;
      days: number;
      changed: number;
    }>(
      `WITH report AS (
         UPDATE public.absence_reports SET status = $2, decided_by = $3,
           decided_at = now(), reply = nullif($4, '')
         WHERE report_id = $1 AND status = 'new'
         RETURNING student_uuid, first_day, last_day, part
       ), days AS (
         SELECT DISTINCT r.student_uuid, d.day,
           coalesce(a.kind, 'present') AS old_kind,
           CASE WHEN r.part = 'all_day' THEN $2 ELSE 'part_' || $2 END AS kind
         FROM report r
         JOIN public.enrollments e ON e.student_uuid = r.student_uuid
         JOIN public.school_days d ON d.district_id = e.district_id
           AND d.day BETWEEN e.entry_date AND coalesce(e.exit_date, 'infinity')
           AND d.day BETWEEN r.first_day AND r.last_day
         LEFT JOIN public.absences a
           ON a.student_uuid = r.student_uuid AND a.day = d.day
         WHERE $2 <> 'no_change'
       ), saved AS (
         INSERT INTO public.absences
           (student_uuid, day, kind, reason, periods, updated_by)
         SELECT student_uuid, day, kind, nullif($5, ''),
           nullif($6::smallint[], '{}'), $3
         FROM days
         WHERE old_kind = 'present'
           OR (kind = 'excused' AND old_kind = 'unexcused')
           OR (kind = 'part_excused' AND old_kind = 'part_unexcused')
         ON CONFLICT (student_uuid, day) DO UPDATE SET
           kind = excluded.kind, reason = excluded.reason,
           periods = excluded.periods, updated_by = excluded.updated_by,
           updated_at = now()
         WHERE (absences.kind, excluded.kind) IN (('unexcused', 'excused'),
           ('part_unexcused', 'part_excused'))
         RETURNING student_uuid, day, kind
       ), logged AS (
         INSERT INTO public.attendance_changes
           (student_uuid, day, old_kind, new_kind, changed_by)
         SELECT s.student_uuid, s.day, d.old_kind, s.kind, $3
         FROM saved s JOIN days d USING (student_uuid, day)
       )
       SELECT (SELECT count(*)::int FROM report) AS done,
         (SELECT count(*)::int FROM days WHERE old_kind <> kind) AS days,
         (SELECT count(*)::int FROM saved) AS changed`,
      [
        reportId,
        decision,
        user.username,
        reply,
        decision === "excused" ? excuse : "",
        needsPeriods ? periods : [],
      ],
    );
    if (rows[0].done === 0) {
      return fail("Someone else has checked this already. Reload the page.");
    }
    changed = rows[0].changed;
    kept = rows[0].days - changed;
    await logAccess(user, "Checked absence report", {
      studentId: report.student_uuid,
      detail: `${decisions[decision]}: ${changed} ${changed === 1 ? "day" : "days"} changed`,
    });
  } catch (error) {
    logError("Checking an absence report", error);
    return fail("Couldn't save this. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  const count = (days: number) => `${days} ${days === 1 ? "day" : "days"}`;
  return {
    message: [
      decision === "no_change"
        ? "Saved. Attendance stays as it was."
        : `Saved. Attendance changed on ${count(changed)}.`,
      kept > 0 &&
        `${count(kept)} already had something else saved and stayed the same.`,
    ]
      .filter(Boolean)
      .join(" "),
    isError: false,
  };
}

/**
 * Takes an absence off the days still to come, when plans change. Days that
 * have started are corrected on Take attendance, like any other.
 */
export async function undoReport(reportId: string): Promise<Result> {
  const user = await getUser();
  if (!user) redirect("/");
  if (!canReview(user)) return fail(NOT_ALLOWED);
  if (!isUuid(String(reportId))) return fail(NOT_VALID);
  try {
    const params: unknown[] = [reportId, today(), user.username];
    const { rows } = await query<{ student_uuid: string; removed: number }>(
      `WITH report AS (
         UPDATE public.absence_reports r
         SET status = CASE WHEN first_day > $2::date THEN 'cancelled'
             ELSE status END,
           last_day = CASE WHEN first_day > $2::date THEN last_day
             ELSE $2::date END
         WHERE report_id = $1 AND status IN ('excused', 'unexcused')
           AND last_day > $2::date
           AND ${visibleStudents(user, "r.student_uuid", params)}
         RETURNING student_uuid, first_day, decided_at
       ), removed AS (
         -- Only what this report saved. Anything changed since then stays.
         DELETE FROM public.absences a USING report r
         WHERE a.student_uuid = r.student_uuid AND a.day > $2::date
           AND a.day >= r.first_day AND a.updated_at = r.decided_at
         RETURNING a.student_uuid, a.day, a.kind
       ), logged AS (
         INSERT INTO public.attendance_changes
           (student_uuid, day, old_kind, new_kind, changed_by)
         SELECT student_uuid, day, kind, 'present', $3 FROM removed
       )
       SELECT student_uuid, (SELECT count(*)::int FROM removed) AS removed
       FROM report`,
      params,
    );
    if (rows.length === 0) {
      return fail("There are no days to come in this report. Reload the page.");
    }
    await logAccess(user, "Took back absence", {
      studentId: rows[0].student_uuid,
      detail: `${rows[0].removed} ${rows[0].removed === 1 ? "day" : "days"} to come`,
    });
  } catch (error) {
    logError("Taking back an absence", error);
    return fail("Couldn't change this. Please try again.");
  }
  revalidatePath("/dashboard", "layout");
  return null;
}
