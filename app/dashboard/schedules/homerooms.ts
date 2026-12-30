import { hasPeriods } from "../../lib/attendance-kinds";
import { query } from "../../lib/db";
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

export type Move = {
  move_id: string;
  student_uuid: string;
  student: string;
  from_teacher: string | null;
  to_teacher: string;
  moved_on: string;
  reason: string | null;
  moved_by: string;
};

/** A school's latest moves. Check that the person may see the school first. */
export async function loadMoves(schoolId: string) {
  const { rows } = await query<Move>(
    `SELECT m.move_id, m.student_uuid,
       s.last_name || ', ' || s.first_name AS student,
       f.last_name || ', ' || f.first_name AS from_teacher,
       t.last_name || ', ' || t.first_name AS to_teacher,
       m.moved_on, m.reason, m.moved_by
     FROM public.class_moves m
     JOIN public.students s ON s.id = m.student_uuid
     LEFT JOIN public.teachers f ON f.teacher_id = m.from_teacher_id
     JOIN public.teachers t ON t.teacher_id = m.to_teacher_id
     WHERE m.school_id = $1
     ORDER BY m.move_id DESC LIMIT 30`,
    [schoolId],
  );
  return rows;
}
