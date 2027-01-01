import { today } from "../../../lib/school-calendar";
import type { User } from "../../../lib/session";
import { mutedClass } from "../../grades/styles";
import Card from "../../students/[id]/card";
import ActionButton from "./action-button";
import { loadFamilyReports } from "./data";
import FileLinks from "./file-links";
import ReportForm from "./report-form";
import {
  addDays,
  DAYS_AHEAD,
  DAYS_BACK,
  describePart,
  formatDays,
  reasons,
  statuses,
} from "./rules";

/**
 * The form for reporting an absence, and what's been reported so far. Check
 * that the person may see this student before rendering it.
 */
export default async function FamilyReports({
  user,
  studentId,
}: {
  user: User;
  studentId: string;
}) {
  const reports = await loadFamilyReports(user, studentId).catch(
    (error: Error) => {
      console.error("Loading absence reports failed:", error.message);
      return null;
    },
  );
  const day = today();
  return (
    <div id="report" className="scroll-mt-4">
      <Card title="Report an absence">
        <p className={`mb-4 ${mutedClass}`}>
          The school office checks each one and decides if it&apos;s excused.
          Attendance changes after that.
        </p>
        <ReportForm
          studentId={studentId}
          today={day}
          earliest={addDays(day, -DAYS_BACK)}
          latest={addDays(day, DAYS_AHEAD)}
        />
        {reports === null ? (
          <p role="alert" className="mt-6 text-red-600 dark:text-red-400">
            Couldn&apos;t load what you&apos;ve reported. Please try again
            later.
          </p>
        ) : (
          reports.length > 0 && (
            <>
              <h3 className="mt-6 mb-2 font-semibold">Reported so far</h3>
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {reports.map((report) => {
                  const days = formatDays(report.first_day, report.last_day);
                  return (
                    <li
                      key={report.report_id}
                      className="flex flex-wrap items-start justify-between gap-3 py-3"
                    >
                      <div className="min-w-0">
                        <p>
                          <span className="font-medium">{days}</span> ·{" "}
                          {describePart(
                            report.part,
                            report.leaves_at,
                            report.arrives_at,
                          )}
                        </p>
                        <p className={mutedClass}>
                          {reasons[report.reason].label}
                          {!report.is_own && " · Reported by someone else"}
                        </p>
                        {report.note && (
                          <p className="mt-1 text-sm break-words whitespace-pre-wrap">
                            {report.note}
                          </p>
                        )}
                        <FileLinks files={report.files} />
                        <p className="mt-1 text-sm font-medium">
                          {statuses[report.status]}
                        </p>
                        {report.reply && (
                          <p className="text-sm break-words whitespace-pre-wrap">
                            From the office: {report.reply}
                          </p>
                        )}
                      </div>
                      {report.is_own && report.status === "new" && (
                        <ActionButton
                          action="cancel"
                          reportId={report.report_id}
                          label="Cancel"
                          about={`the report for ${days}`}
                          question={`Cancel the report for ${days}?`}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )
        )}
      </Card>
    </div>
  );
}
