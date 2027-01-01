import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { hasPeriods, isKind, kinds } from "../../../lib/attendance-kinds";
import { today } from "../../../lib/school-calendar";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { boxClass, linkClass, mutedClass } from "../../grades/styles";
import DataList from "../../lists/data-list";
import type { Column } from "../../lists/table-state";
import { tabPath } from "../../students/[id]/tab-paths";
import ActionButton from "./action-button";
import { canReview, loadOfficeReports, type OfficeReport } from "./data";
import FileLinks from "./file-links";
import ReviewForm from "./review-form";
import { describePart, formatDays, reasons, statuses } from "./rules";

export const metadata: Metadata = {
  title: "Absences from families | Portal",
};

const gradeLabel = (grade: string) =>
  grade === "K" ? "Kindergarten" : `Grade ${grade}`;

/** What attendance says now, so the office sees if a teacher marked them. */
function describeSaved(days: OfficeReport["days"]) {
  const saved = days.filter(({ kind }) => kind !== null);
  if (days.length === 0) return "None of these are school days now.";
  const count = `${days.length} school ${days.length === 1 ? "day" : "days"}.`;
  if (saved.length === 0) return `${count} No absence saved yet.`;
  const list = saved.map(
    ({ day, kind }) => `${day} ${isKind(kind) ? kinds[kind].label : kind}`,
  );
  return `${count} Saved already: ${list.join("; ")}.`;
}

function Item({ report, day }: { report: OfficeReport; day: string }) {
  const days = formatDays(report.first_day, report.last_day);
  const isNew = report.status === "new";
  const canUndo =
    (report.status === "excused" || report.status === "unexcused") &&
    report.last_day > day;
  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p>
            <Link
              href={tabPath(report.student_uuid, "attendance")}
              className={linkClass}
            >
              {report.student}
            </Link>{" "}
            <span className={mutedClass}>
              {[
                report.student_id,
                report.grade && gradeLabel(report.grade),
                report.school,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </p>
          <p className="mt-1">
            <span className="font-medium">{days}</span> ·{" "}
            {describePart(report.part, report.leaves_at, report.arrives_at)} ·{" "}
            {reasons[report.reason].label}
          </p>
          {report.note && (
            <p className="mt-1 text-sm break-words whitespace-pre-wrap">
              {report.note}
            </p>
          )}
          <FileLinks files={report.files} />
          <p className={`mt-1 ${mutedClass}`}>
            Sent by {report.reporter} on {report.reported_at}.
            {report.status !== "cancelled" && ` ${describeSaved(report.days)}`}
          </p>
          {!isNew && (
            <p className="mt-1 text-sm">
              <span className="font-medium">{statuses[report.status]}</span>
              {report.decided_by &&
                ` · Checked by ${report.decided_by} on ${report.decided_at}`}
              {report.reply && ` · Reply: ${report.reply}`}
            </p>
          )}
        </div>
        {canUndo && (
          <ActionButton
            action="undo"
            reportId={report.report_id}
            label="Take back days to come"
            about={`for ${report.student}`}
            question={`Take the absence off every day after today for ${report.student}? Today and earlier days stay as they are.`}
          />
        )}
      </div>
      {isNew && (
        <ReviewForm
          reportId={report.report_id}
          student={report.student}
          suggested={reasons[report.reason].excuse}
          showPeriods={
            report.part !== "all_day" && hasPeriods(report.grade ?? "")
          }
        />
      )}
    </>
  );
}

const columns: Column[] = [
  { key: "student", label: "Student" },
  { key: "id", label: "Student ID" },
  { key: "school", label: "School", pick: true },
  { key: "grade", label: "Grade", type: "grade" },
  { key: "first", label: "First day", type: "date" },
  { key: "reason", label: "Reason", pick: true },
  { key: "status", label: "Status", pick: true },
];

function ReportList({
  reports,
  day,
}: {
  reports: OfficeReport[];
  day: string;
}) {
  return (
    <DataList
      columns={columns}
      className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
      itemClassName="px-5 py-4"
      rows={reports.map((report) => ({
        id: report.report_id,
        values: [
          report.student,
          report.student_id,
          report.school,
          report.grade,
          report.first_day,
          reasons[report.reason].label,
          statuses[report.status],
        ],
        item: <Item report={report} day={day} />,
      }))}
    />
  );
}

async function Reports() {
  const user = await requireUser();
  if (!canReview(user)) return <NoAccess />;
  const lists = await Promise.all([
    loadOfficeReports(user, true),
    loadOfficeReports(user, false),
  ]).catch((error: Error) => {
    console.error("Loading absence reports failed:", error.message);
    return null;
  });
  if (!lists) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load these. Please try again later.
      </p>
    );
  }
  const [waiting, checked] = lists;
  const day = today();
  return (
    <>
      <h2 className="mb-4 text-xl font-semibold">To check</h2>
      {waiting.length === 0 ? (
        <p>Nothing to check right now.</p>
      ) : (
        <ReportList reports={waiting} day={day} />
      )}
      <h2 className="mt-10 mb-4 text-xl font-semibold">Earlier</h2>
      {checked.length === 0 ? (
        <p>Nothing here yet.</p>
      ) : (
        <ReportList reports={checked} day={day} />
      )}
    </>
  );
}

export default function AbsencesPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Link
          href="/dashboard/attendance"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← Attendance
        </Link>
        <h1 className="mb-2 text-3xl font-semibold tracking-tight">
          Absences from families
        </h1>
        <p className={`mb-6 ${mutedClass}`}>
          Attendance only changes when you save a decision. Excused absences
          still to come show up on the teacher&apos;s attendance that day.
        </p>
        <Suspense fallback={<p>Loading…</p>}>
          <Reports />
        </Suspense>
      </div>
    </main>
  );
}
