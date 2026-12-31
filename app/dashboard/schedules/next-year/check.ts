import { hasPeriods } from "../../../lib/attendance-kinds";
import type { PlannedClass } from "./plan";

/** A student at the school they go to next year. */
export type NextYearStudent = {
  id: string;
  name: string;
  student_id: string;
  /** Next year's grade. */
  grade: string;
  repeats: boolean;
  /** Next year's classes they have at this school. */
  places: string[];
};

/** Counts the students in each class. */
export function countPlaces(students: NextYearStudent[]) {
  const counts = new Map<string, number>();
  for (const { places } of students) {
    for (const id of places) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  return counts;
}

/** The periods a school has planned classes in. */
export const periodsIn = (classes: PlannedClass[]) =>
  [
    ...new Set(
      classes.flatMap(({ period }) => (period === null ? [] : [period])),
    ),
  ].sort((a, b) => a - b);

/** Everything about a school's plan that someone should look at. */
export function checkSchool(
  classes: PlannedClass[],
  students: NextYearStudent[],
) {
  const byId = new Map(classes.map((item) => [item.planned_id, item]));
  const periods = periodsIn(classes);
  const counts = countPlaces(students);
  const unplaced: NextYearStudent[] = [];
  const missing: { student: NextYearStudent; periods: number[] }[] = [];
  const wrong: { student: NextYearStudent; item: PlannedClass }[] = [];
  const twice: { student: NextYearStudent; course: string }[] = [];
  for (const student of students) {
    const own = student.places.flatMap((id) => byId.get(id) ?? []);
    if (own.length === 0) {
      unplaced.push(student);
      continue;
    }
    if (!hasPeriods(student.grade)) {
      for (const item of own) {
        if (!item.grades.includes(student.grade)) wrong.push({ student, item });
      }
      continue;
    }
    const free = periods.filter(
      (period) => !own.some((item) => item.period === period),
    );
    if (free.length > 0) missing.push({ student, periods: free });
    const names = own.map((item) => item.course_name);
    const course = names.find((name, index) => names.indexOf(name) !== index);
    if (course) twice.push({ student, course });
  }
  return {
    unplaced,
    missing,
    wrong,
    twice,
    noTeacher: classes.filter((item) => !item.teacher_id || item.is_gone),
    over: classes.flatMap((item) => {
      const count = counts.get(item.planned_id) ?? 0;
      return item.seat_limit !== null && count > item.seat_limit
        ? [{ item, count }]
        : [];
    }),
    empty: classes.filter((item) => !counts.get(item.planned_id)),
  };
}

export type SchoolCheck = ReturnType<typeof checkSchool>;

/** Students without any class. Families would see nothing for them. */
export const countBlocks = (check: SchoolCheck) =>
  check.unplaced.length + check.wrong.length;
/** Things worth fixing that don't stop anyone from publishing. */
export const countWarnings = (check: SchoolCheck) =>
  check.missing.length +
  check.twice.length +
  check.noTeacher.length +
  check.over.length;
