import Link from "next/link";
import { hasPeriods } from "../../lib/attendance-kinds";
import { linkClass } from "../grades/styles";
import DataTable from "../lists/data-table";
import {
  periodsOf,
  type Schedule,
  type ScheduledClass,
  studentScheduleHref,
} from "./data";

/** How many students show at once. The filters look through all of them. */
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

  return (
    <DataTable
      limit={SHOWN}
      columns={[
        { key: "student", label: "Student" },
        { key: "grade", label: "Grade", type: "grade" },
        ...periods.map((period) => ({
          key: `period${period}`,
          label: `Period ${period}`,
          pick: true,
          className: "align-top min-w-28",
        })),
      ]}
      rows={students.map((student) => {
        const own = student.class_ids
          .map((id) => classes.get(id))
          .filter((item): item is ScheduledClass => !!item);
        const names = periods.map(
          (period) =>
            own.find((item) => item.period === period)?.course_name ??
            "No class",
        );
        return {
          id: student.id,
          values: [student.name, student.grade, ...names],
          cells: [
            <Link
              key="student"
              href={studentScheduleHref(student.id)}
              className={linkClass}
            >
              {student.name}
            </Link>,
            student.grade,
            ...names.map((name, index) =>
              name === "No class" ? (
                <span
                  key={index}
                  className="font-medium text-amber-700 dark:text-amber-400"
                >
                  {name}
                </span>
              ) : (
                name
              ),
            ),
          ],
        };
      })}
    />
  );
}
