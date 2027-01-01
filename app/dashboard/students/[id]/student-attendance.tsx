import {
  attendedInPerson,
  daysAbsent,
  isChronicallyAbsent,
  isTruant,
  loadStudentSummaries,
  percent,
} from "../../../lib/attendance";
import { isKind, kinds } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import DataList from "../../lists/data-list";
import DataTable from "../../lists/data-table";
import type { Column } from "../../lists/table-state";

/** A student's attendance by year. Check the session before rendering it. */
export default async function StudentAttendance({
  studentId,
}: {
  studentId: string;
}) {
  const data = await Promise.all([
    loadStudentSummaries(studentId, today()),
    query<{
      day: string;
      kind: string;
      reason: string | null;
      periods: number[] | null;
    }>(
      `SELECT a.day, a.kind, a.reason, a.periods FROM public.absences a
       JOIN public.students s ON s.id = a.student_uuid
       JOIN public.school_days d ON d.district_id = s.district_id
         AND d.day = a.day
       WHERE a.student_uuid = $1 AND a.day <= $2 AND a.day >= (
         SELECT max(entry_date) FROM public.enrollments WHERE student_uuid = $1)
       ORDER BY a.day DESC`,
      [studentId, today()],
    ),
  ]).catch((error: Error) => {
    console.error("Loading attendance failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load attendance. Please try again later.
      </p>
    );
  }

  const [years, { rows: absences }] = data;
  if (years.length === 0) return <p>No attendance yet.</p>;

  const nowrap = { className: "whitespace-nowrap" };
  const columns: Column[] = [
    { key: "year", label: "Year", ...nowrap },
    { key: "grade", label: "Grade", type: "grade" },
    { key: "enrolled", label: "Enrolled", type: "number" },
    { key: "attended", label: "Attended", type: "number" },
    { key: "excused", label: "Excused", type: "number" },
    { key: "unexcused", label: "Unexcused", type: "number" },
    { key: "suspended", label: "Suspended", type: "number" },
    { key: "absent", label: "Absent", type: "number" },
    { key: "notes", label: "Notes", pick: true, ...nowrap },
  ];
  return (
    <>
      <DataTable
        inCard
        columns={columns}
        rows={years.map((year) => {
          const values = [
            year.school_year,
            year.grade_level,
            year.expected,
            attendedInPerson(year),
            year.excused,
            year.unexcused,
            year.out_suspension + year.in_suspension,
            year.expected > 0
              ? Number(((daysAbsent(year) / year.expected) * 100).toFixed(1))
              : null,
            [
              isChronicallyAbsent(year) && "Chronically absent",
              isTruant(year) && "Truant",
            ]
              .filter(Boolean)
              .join(", "),
          ];
          return {
            id: `${year.school_year} ${year.school_id}`,
            values,
            cells: values.map((value, index) =>
              index === 7 ? percent(daysAbsent(year), year.expected) : value,
            ),
          };
        })}
      />
      <details className="mt-4">
        <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
          Absences and partial days in {years[0].school_year} ({absences.length}
          )
        </summary>
        <div className="mt-3">
          {absences.length > 0 && (
            <DataList
              className="divide-y divide-zinc-100 text-sm dark:divide-zinc-900"
              itemClassName="py-2"
              columns={[
                { key: "day", label: "Date", type: "date" },
                { key: "kind", label: "Kind", pick: true },
                { key: "reason", label: "Reason", pick: true },
              ]}
              rows={absences.map(({ day, kind, reason, periods }) => {
                const label = isKind(kind) ? kinds[kind].label : kind;
                return {
                  id: day,
                  values: [day, label, reason],
                  item: (
                    <>
                      <span className="mr-3 tabular-nums">{day}</span>
                      {label}
                      {reason && ` · ${reason}`}
                      {periods && ` · Missed periods ${periods.join(", ")}`}
                    </>
                  ),
                };
              })}
            />
          )}
        </div>
      </details>
      <a
        href={`/dashboard/attendance/reports/student?id=${studentId}`}
        target="_blank"
        className="mt-4 inline-flex h-10 items-center rounded-lg border border-zinc-300 px-4 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900"
      >
        Attendance PDF
      </a>
    </>
  );
}
