import { hasPeriods } from "../../lib/attendance-kinds";
import { compareGrades } from "../student-filters";
import type { Schedule, ScheduledStudent } from "./data";

/** An elementary teacher with every subject they teach the same students. */
export type Homeroom = {
  teacher_id: string;
  name: string;
  /** Whether students can be moved here. */
  is_active: boolean;
  room: string | null;
  seats: number | null;
  students: ScheduledStudent[];
  /** The grades of its students, in order. */
  grades: string[];
};

const gradesOf = (students: ScheduledStudent[]) =>
  [...new Set(students.map(({ grade }) => grade))].sort(compareGrades);

/** A school's elementary classrooms, and the students who aren't in one. */
export function readHomerooms({ teachers, classes, students }: Schedule) {
  const young = students.filter(({ grade }) => !hasPeriods(grade));
  const homerooms = teachers.flatMap((teacher): Homeroom[] => {
    const own = classes.filter(
      (item) => item.teacher_id === teacher.teacher_id && item.period === null,
    );
    if (own.length === 0) return [];
    const ids = new Set(own.map(({ class_id }) => class_id));
    const inRoom = young.filter(({ class_ids }) =>
      class_ids.some((id) => ids.has(id)),
    );
    const [{ room, seat_limit: seats }] = own;
    return [
      { ...teacher, room, seats, students: inRoom, grades: gradesOf(inRoom) },
    ];
  });
  homerooms.sort((a, b) =>
    a.grades.length && b.grades.length
      ? compareGrades(a.grades[0], b.grades[0])
      : b.grades.length - a.grades.length,
  );
  const placed = new Set(
    homerooms.flatMap((room) => room.students.map(({ id }) => id)),
  );
  return {
    homerooms,
    unassigned: young.filter(({ id }) => !placed.has(id)),
    grades: gradesOf(young),
  };
}
