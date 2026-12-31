import Link from "next/link";
import type { User } from "../../lib/session";
import { boxClass, linkClass, mutedClass } from "../grades/styles";
import DataList from "../lists/data-list";
import { studentPath } from "../students/[id]/student-tabs";
import type { ScheduledStudent } from "./data";

export const LoadError = () => (
  <p role="alert" className="text-red-600 dark:text-red-400">
    Couldn&apos;t load schedules. Please try again later.
  </p>
);

/** Reports a failed load and returns undefined, so the page can say so. */
export const failed = (error: Error) => {
  console.error("Loading schedules failed:", error.message);
  return undefined;
};

export const countStudents = (count: number) =>
  `${count} ${count === 1 ? "student" : "students"}`;

/** "Room 12", but just "Gym 2" for a room with a name. */
export const formatRoom = (room: string | null) =>
  room && /^\d/.test(room) ? `Room ${room}` : room;

/** Students' names, each linked to their record or to `href`. */
export function StudentNames({
  user,
  students,
  href = (id) => studentPath(user, id),
}: {
  user: User;
  href?: (id: string) => string;
  students: ScheduledStudent[];
}) {
  return (
    <DataList
      className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
      itemClassName="flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2"
      columns={[
        { key: "name", label: "Name" },
        { key: "grade", label: "Grade", type: "grade" },
        { key: "id", label: "Student ID" },
      ]}
      rows={students.map(({ id, name, student_id, grade }) => ({
        id,
        values: [name, grade, student_id],
        item: (
          <>
            <Link href={href(id)} className={linkClass}>
              {name}
            </Link>
            <span className={mutedClass}>
              Grade {grade} · ID {student_id}
            </span>
          </>
        ),
      }))}
    />
  );
}
