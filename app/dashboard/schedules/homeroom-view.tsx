import Link from "next/link";
import { can, type User } from "../../lib/session";
import { boxClass, linkClass, mutedClass } from "../grades/styles";
import { studentPath } from "../students/[id]/student-tabs";
import AssignForm, { type Column } from "./assign-form";
import { type Schedule, scheduleHref } from "./data";
import { type Homeroom, loadMoves, readHomerooms } from "./homerooms";
import { countStudents, failed, formatRoom } from "./parts";
import SeatsForm from "./seats-form";

const gradeLabel = (grade: string) =>
  grade === "K" ? "Kindergarten" : `Grade ${grade}`;

const describe = ({ room, seats, students }: Homeroom) =>
  [
    formatRoom(room),
    seats === null
      ? countStudents(students.length)
      : `${students.length} of ${seats} seats`,
  ]
    .filter(Boolean)
    .join(" · ");

async function Moves({ user, schoolId }: { user: User; schoolId: string }) {
  const moves = await loadMoves(schoolId).catch(failed);
  return (
    <section className={`mt-6 p-5 ${boxClass}`}>
      <h2 className="mb-3 text-lg font-semibold">Recent moves</h2>
      {!moves ? (
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load the moves. Please try again later.
        </p>
      ) : moves.length === 0 ? (
        <p>Nobody has been moved yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-900">
          {moves.map((move) => (
            <li key={move.move_id} className="py-2">
              <Link
                href={studentPath(user, move.student_uuid)}
                className={linkClass}
              >
                {move.student}
              </Link>{" "}
              <span className="text-sm">
                {move.from_teacher
                  ? `from ${move.from_teacher} to ${move.to_teacher}`
                  : `assigned to ${move.to_teacher}`}
              </span>
              <span className={`block break-words ${mutedClass}`}>
                {[move.moved_on, `by ${move.moved_by}`, move.reason]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** An elementary school's teachers, or one grade's students by teacher. */
export default function HomeroomView({
  user,
  schoolId,
  schedule,
  requestedGrade,
}: {
  user: User;
  schoolId: string;
  schedule: Schedule;
  requestedGrade: unknown;
}) {
  const { homerooms, unassigned, grades } = readHomerooms(schedule);
  const grade = grades.find((item) => item === requestedGrade);
  const canEdit = can(user, "assign_classes");

  const inGrade = (room: Homeroom) =>
    room.students.filter((student) => student.grade === grade);
  const toColumn = (
    id: string,
    name: string,
    detail: string,
    students: Homeroom["students"],
  ): Column => ({
    id,
    name,
    detail,
    students: students.map((student) => ({
      id: student.id,
      name: student.name,
      href: studentPath(user, student.id),
    })),
  });
  const waiting = unassigned.filter((student) => student.grade === grade);

  return (
    <>
      <nav aria-label="Grade" className="mb-6 flex flex-wrap gap-2">
        {[undefined, ...grades].map((item) => (
          <Link
            key={item ?? ""}
            href={scheduleHref(schoolId, { grade: item })}
            aria-current={item === grade ? "page" : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
              item === grade
                ? "bg-blue-600 text-white"
                : "hover:bg-zinc-200 dark:hover:bg-zinc-900"
            }`}
          >
            {item ? gradeLabel(item) : "All teachers"}
          </Link>
        ))}
      </nav>

      {grade ? (
        <AssignForm
          key={grade}
          schoolId={schoolId}
          canEdit={canEdit}
          columns={[
            toColumn("", "Not assigned", countStudents(waiting.length), waiting),
            ...homerooms
              .filter((room) => room.grades.includes(grade))
              .map((room) => {
                const others = room.students.length - inGrade(room).length;
                return toColumn(
                  room.teacher_id,
                  room.name,
                  describe(room) +
                    (others > 0 ? ` · ${others} in other grades` : ""),
                  inGrade(room),
                );
              }),
          ]}
          targets={homerooms
            .filter((room) => room.is_active)
            .map((room) => ({
              id: room.teacher_id,
              label: [
                room.name,
                ...(room.grades.includes(grade)
                  ? []
                  : room.grades.map(gradeLabel)),
                describe(room),
              ].join(" · "),
              isSameGrade: room.grades.includes(grade),
              count: room.students.length,
              seats: room.seats,
            }))}
        />
      ) : (
        <>
          {homerooms.length === 0 ? (
            <p>No teachers have classes this year.</p>
          ) : (
            <ul
              className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
            >
              {homerooms.map((room) => (
                <li
                  key={room.teacher_id}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3"
                >
                  <span className="min-w-0">
                    <span className="font-medium">{room.name}</span>
                    <span className={`block ${mutedClass}`}>
                      {room.grades.length === 0 && "No students yet · "}
                      {room.grades.map((item) => (
                        <span key={item}>
                          <Link
                            href={scheduleHref(schoolId, { grade: item })}
                            className={linkClass}
                          >
                            {gradeLabel(item)}
                          </Link>
                          {" · "}
                        </span>
                      ))}
                      {describe(room)}
                    </span>
                  </span>
                  {canEdit && room.is_active && (
                    <SeatsForm
                      schoolId={schoolId}
                      teacherId={room.teacher_id}
                      name={room.name}
                      seats={room.seats}
                    />
                  )}
                </li>
              ))}
            </ul>
          )}
          <section className={`mt-6 p-5 ${boxClass}`}>
            <h2 className="mb-3 text-lg font-semibold">Not assigned</h2>
            {unassigned.length === 0 ? (
              <p>Every student has a teacher.</p>
            ) : (
              <ul className="space-y-1">
                {grades.map((item) => {
                  const count = unassigned.filter(
                    (student) => student.grade === item,
                  ).length;
                  return (
                    count > 0 && (
                      <li key={item}>
                        <Link
                          href={scheduleHref(schoolId, { grade: item })}
                          className={linkClass}
                        >
                          {gradeLabel(item)}
                        </Link>{" "}
                        <span className={mutedClass}>
                          {countStudents(count)}
                        </span>
                      </li>
                    )
                  );
                })}
              </ul>
            )}
          </section>
        </>
      )}
      <Moves user={user} schoolId={schoolId} />
    </>
  );
}
