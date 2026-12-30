import Link from "next/link";
import { hasPeriods } from "../../lib/attendance-kinds";
import { boxClass, linkClass, mutedClass } from "../grades/styles";
import {
  periodsOf,
  type Schedule,
  type ScheduledClass,
  studentScheduleHref,
} from "./data";
import { countStudents } from "./parts";

/** How many students show at once. A grade or name narrows the rest down. */
const SHOWN = 100;

/** Every student's classes, period by period. */
export default function StudentView({
  schedule,
  grade,
  search,
}: {
  schedule: Schedule;
  grade?: string;
  search: string;
}) {
  const periods = periodsOf(schedule);
  const classes = new Map(
    schedule.classes.map((item) => [item.class_id, item]),
  );
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const students = schedule.students.filter(
    (student) =>
      hasPeriods(student.grade) &&
      (!grade || student.grade === grade) &&
      words.every((word) =>
        `${student.name} ${student.student_id}`.toLowerCase().includes(word),
      ),
  );
  if (students.length === 0) return <p>No students match.</p>;

  const cellClass = "px-3 py-2 text-left align-top";
  return (
    <>
      <p className={`mb-3 ${mutedClass}`}>
        {countStudents(students.length)}
        {students.length > SHOWN &&
          `. Showing the first ${SHOWN}: choose a grade or type a name to see the rest.`}
      </p>
      <div className={`overflow-x-auto ${boxClass}`}>
        <table className="w-full min-w-[56rem] text-sm">
          <caption className="sr-only">Classes by student and period</caption>
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              <th scope="col" className={cellClass}>
                Student
              </th>
              {periods.map((period) => (
                <th key={period} scope="col" className={cellClass}>
                  Period {period}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {students.slice(0, SHOWN).map((student) => {
              const own = student.class_ids
                .map((id) => classes.get(id))
                .filter((item): item is ScheduledClass => !!item);
              return (
                <tr key={student.id}>
                  <th scope="row" className={`font-normal ${cellClass}`}>
                    <Link
                      href={studentScheduleHref(student.id)}
                      className={linkClass}
                    >
                      {student.name}
                    </Link>
                    <span className={`block ${mutedClass}`}>
                      Grade {student.grade}
                    </span>
                  </th>
                  {periods.map((period) => (
                    <td key={period} className={cellClass}>
                      {own.find((item) => item.period === period)
                        ?.course_name ?? (
                        <span className="font-medium text-amber-700 dark:text-amber-400">
                          No class
                        </span>
                      )}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
