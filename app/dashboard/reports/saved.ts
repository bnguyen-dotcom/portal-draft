import { query } from "../../lib/db";
import type { User } from "../../lib/session";
import { isReportId, type ReportId, reportOf, type Starter } from "./catalog";
import { canSeeReport } from "./data";

export type SavedReport = {
  /** Null for a suggested report that isn't saved yet. */
  id: string | null;
  report: ReportId;
  title: string;
  options: Record<string, unknown>;
  isWide: boolean;
};

export const MAX_SAVED = 12;

/** The starting dashboard that suits someone's group. */
export const usualStarter = (user: User): Starter =>
  user.group === "teacher"
    ? "teacher"
    : user.group === "office"
      ? "principal"
      : "district";

/** A person's own dashboard, or null if they haven't made one. */
export async function loadSaved(user: User): Promise<SavedReport[] | null> {
  const { rows } = await query<{
    saved_id: string;
    report: string;
    title: string;
    options: Record<string, unknown>;
    is_wide: boolean;
  }>(
    `SELECT saved_id, report, title, options, is_wide
     FROM public.saved_reports WHERE user_id = $1
     ORDER BY position, saved_id`,
    [user.id],
  );
  if (rows.length === 0) return null;
  // Someone's permissions can change after they save a report.
  return rows.flatMap(({ saved_id, report, title, options, is_wide }) =>
    isReportId(report) && canSeeReport(user, report)
      ? [{ id: String(saved_id), report, title, options, isWide: is_wide }]
      : [],
  );
}

export const suggested = (user: User, reports: ReportId[]): SavedReport[] =>
  reports
    .filter((report) => canSeeReport(user, report))
    .map((report) => ({
      id: null,
      report,
      title: reportOf(report).title,
      options: {},
      isWide: reportOf(report).kinds[0] === "people",
    }));
