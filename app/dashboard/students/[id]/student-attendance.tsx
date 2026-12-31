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
       WHERE a.student_uuid = $1 AND a.day >= (
         SELECT max(entry_date) FROM public.enrollments WHERE student_uuid = $1)
       ORDER BY a.day DESC`,
      [studentId],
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

  const headings = [
    "Year",
    "Grade",
    "Enrolled",
    "Attended",
    "Excused",
    "Unexcused",
    "Suspended",
    "Absent",
    "",
  ];
  return (
    <>
      <div className="relative overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              {headings.map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="py-2 pr-4 font-semibold whitespace-nowrap"
                >
                  {heading || <span className="sr-only">Notes</span>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {years.map((year) => (
              <tr key={`${year.school_year} ${year.school_id}`}>
                {[
                  year.school_year,
                  year.grade_level,
                  year.expected,
                  attendedInPerson(year),
                  year.excused,
                  year.unexcused,
                  year.out_suspension + year.in_suspension,
                  percent(daysAbsent(year), year.expected),
                  [
                    isChronicallyAbsent(year) && "Chronically absent",
                    isTruant(year) && "Truant",
                  ]
                    .filter(Boolean)
                    .join(", "),
                ].map((value, index) => (
                  <td key={index} className="py-2 pr-4 whitespace-nowrap">
                    {value}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="mt-4">
        <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
          Absences and partial days in {years[0].school_year} ({absences.length})
        </summary>
        <ul className="mt-2 divide-y divide-zinc-100 text-sm dark:divide-zinc-900">
          {absences.map(({ day, kind, reason, periods }) => (
            <li key={day} className="py-2">
              <span className="mr-3 tabular-nums">{day}</span>
              {isKind(kind) ? kinds[kind].label : kind}
              {reason && ` · ${reason}`}
              {periods && ` · Missed periods ${periods.join(", ")}`}
            </li>
          ))}
        </ul>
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
