import { visibleSchools } from "../../../lib/access";
import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import type { User } from "../../../lib/session";
import { gradesBetween } from "../../schools/bell-rows";
import { checkSchool, type NextYearStudent } from "./check";
import { enrolledNow, THIS_YEAR } from "../data";
import { type Planned, planStep } from "./move-up";

/** SQL for the school year after the one the app is on. */
export const NEXT_YEAR = `(SELECT (left(y.latest, 4)::int + 1) || '-'
  || (left(y.latest, 4)::int + 2) FROM (SELECT ${THIS_YEAR} AS latest) y)`;

export type DistrictPlan = {
  district_id: string;
  district_name: string;
  school_year: string;
  started_by: string | null;
  started_at: Date | null;
  first_day: string | null;
  last_day: string | null;
  published_at: Date | null;
  published_by: string | null;
};

/** The districts of the schools this person sees, with next year's draft. */
export async function loadPlans(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<DistrictPlan>(
    `SELECT d.district_id, d.district_name, y.school_year, p.started_by,
       p.started_at, p.first_day, p.last_day, p.published_at, p.published_by
     FROM public.districts d
     CROSS JOIN (SELECT ${NEXT_YEAR} AS school_year) y
     LEFT JOIN public.year_plans p USING (district_id, school_year)
     WHERE EXISTS (SELECT 1 FROM public.schools s
       WHERE s.district_id = d.district_id
         AND ${visibleSchools(user, "s.school_id", params)})
     ORDER BY d.district_name`,
    params,
  );
  return rows;
}

export type DistrictSchool = {
  school_id: string;
  school_name: string;
  grades: string[];
};

/** Every school in a district, since students can go on to any of them. */
export async function loadDistrictSchools(districtId: string) {
  const { rows } = await query<
    Omit<DistrictSchool, "grades"> &
      Record<"lowest_grade" | "highest_grade", string | null>
  >(
    `SELECT school_id, school_name, lowest_grade, highest_grade
     FROM public.schools WHERE district_id = $1 ORDER BY school_name`,
    [districtId],
  );
  return rows.map(
    ({ lowest_grade, highest_grade, ...school }): DistrictSchool => ({
      ...school,
      grades: gradesBetween(lowest_grade, highest_grade),
    }),
  );
}

export async function loadSchoolGrades(schoolId: string) {
  const { rows } = await query<
    Record<"lowest_grade" | "highest_grade", string | null>
  >(
    `SELECT lowest_grade, highest_grade FROM public.schools
     WHERE school_id = $1`,
    [schoolId],
  );
  return rows.flatMap(({ lowest_grade, highest_grade }) =>
    gradesBetween(lowest_grade, highest_grade),
  );
}

export const gradesBySchool = (schools: DistrictSchool[]) =>
  new Map(schools.map(({ school_id, grades }) => [school_id, grades]));

// Any school: each row's own school always matches.
const everyone = enrolledNow("school_id", "$2::date");
const choices = `LEFT JOIN public.planned_students p
  ON p.student_uuid = e.student_uuid AND p.school_year = ${NEXT_YEAR}`;

export type NextGrade = { all: number; incoming: number };
export type SchoolTotals = {
  /** Next year's students by grade. */
  grades: Map<string, NextGrade>;
  /** This year's students who still need a school for next year. */
  needs: number;
};

/** Counts next year's students at every school of a district. */
export async function loadTotals(
  districtId: string,
  gradesOf: ReadonlyMap<string, string[]>,
) {
  const { rows } = await query<Planned & { count: number }>(
    `SELECT e.school_id, e.grade_level AS grade, p.choice,
       p.school_id AS to_school, count(*)::int AS count
     FROM ${everyone} e
     JOIN public.schools s ON s.school_id = e.school_id
     ${choices}
     WHERE s.district_id = $1
     GROUP BY 1, 2, 3, 4`,
    [districtId, today()],
  );
  const totals = new Map<string, SchoolTotals>();
  const of = (schoolId: string) => {
    const found = totals.get(schoolId) ?? { grades: new Map(), needs: 0 };
    totals.set(schoolId, found);
    return found;
  };
  for (const row of rows) {
    const next = planStep(row, gradesOf);
    if (next.step === "needs") of(row.school_id).needs += row.count;
    if (!next.school_id || !next.grade) continue;
    const { grades } = of(next.school_id);
    const total = grades.get(next.grade) ?? { all: 0, incoming: 0 };
    total.all += row.count;
    if (next.school_id !== row.school_id) total.incoming += row.count;
    grades.set(next.grade, total);
  }
  return totals;
}

export type NextStudent = Planned & {
  id: string;
  name: string;
  student_id: string;
};

/** A school's students this year, with what is planned for them. */
export async function loadNextStudents(schoolId: string) {
  const { rows } = await query<NextStudent>(
    `SELECT s.id, s.last_name || ', ' || s.first_name AS name, s.student_id,
       e.school_id, e.grade_level AS grade, p.choice, p.school_id AS to_school
     FROM ${enrolledNow("$1", "$2::date")} e
     JOIN public.students s ON s.id = e.student_uuid
     ${choices}
     ORDER BY s.last_name, s.first_name, s.id`,
    [schoolId, today()],
  );
  return rows;
}

export type PlannedClass = {
  planned_id: string;
  teacher_id: string | null;
  teacher: string | null;
  /** The teacher has since left the school's list. */
  is_gone: boolean;
  course_name: string | null;
  period: number | null;
  grades: string[];
  room: string | null;
  seat_limit: number | null;
  version: number;
};

/** Next year's classes at a school, or at every school in a district. */
export async function loadPlannedClasses(
  id: string,
  column: "school_id" | "district_id" = "school_id",
) {
  const { rows } = await query<PlannedClass & { school_id: string }>(
    `SELECT c.planned_id::text, c.school_id, c.teacher_id,
       t.last_name || ', ' || t.first_name AS teacher,
       coalesce(NOT t.is_active, false) AS is_gone,
       c.course_name, c.period, c.grades, c.room, c.seat_limit, c.version
     FROM public.planned_classes c
     LEFT JOIN public.teachers t USING (teacher_id)
     WHERE c.${column} = $1 AND c.school_year = ${NEXT_YEAR}
     ORDER BY c.period, c.course_name, teacher, c.planned_id`,
    [id],
  );
  return rows;
}

export type DistrictStudent = NextStudent & {
  /** Next year's classes they have, at any school. */
  places: string[];
};

/** Every student in a district now, with next year's choice and classes. */
export async function loadDistrictStudents(districtId: string) {
  const { rows } = await query<DistrictStudent>(
    `SELECT s.id, s.last_name || ', ' || s.first_name AS name, s.student_id,
       e.school_id, e.grade_level AS grade, p.choice, p.school_id AS to_school,
       ARRAY(SELECT x.planned_id::text FROM public.planned_places x
         WHERE x.student_uuid = s.id AND x.school_year = ${NEXT_YEAR}
         ORDER BY x.slot) AS places
     FROM ${everyone} e
     JOIN public.students s ON s.id = e.student_uuid
     ${choices}
     WHERE s.district_id = $1
     ORDER BY s.last_name, s.first_name, s.id`,
    [districtId, today()],
  );
  return rows;
}

/** Sorts students by the school they go to next year. */
export function groupNextYear(
  students: DistrictStudent[],
  gradesOf: ReadonlyMap<string, string[]>,
  classes: { planned_id: string; school_id: string }[],
) {
  const schoolOf = new Map(
    classes.map(({ planned_id, school_id }) => [planned_id, school_id]),
  );
  const groups = new Map<string, NextYearStudent[]>();
  for (const { id, name, student_id, places, ...student } of students) {
    const next = planStep(student, gradesOf);
    if (!next.school_id || !next.grade) continue;
    const group = groups.get(next.school_id) ?? [];
    groups.set(next.school_id, group);
    group.push({
      id,
      name,
      student_id,
      grade: next.grade,
      repeats: next.step === "repeat",
      // A place at another school is from before their plans changed.
      places: places.filter((item) => schoolOf.get(item) === next.school_id),
    });
  }
  return groups;
}

/** Loads a district's whole plan, and checks each school's part of it. */
export async function loadChecks(districtId: string) {
  const [schools, students, classes] = await Promise.all([
    loadDistrictSchools(districtId),
    loadDistrictStudents(districtId),
    loadPlannedClasses(districtId, "district_id"),
  ]);
  const gradesOf = gradesBySchool(schools);
  const groups = groupNextYear(students, gradesOf, classes);
  return {
    students,
    groups,
    gradesOf,
    schools: schools.map((school) => {
      const own = classes.filter((item) => item.school_id === school.school_id);
      const next = groups.get(school.school_id) ?? [];
      return {
        ...school,
        classes: own,
        students: next,
        check: checkSchool(own, next),
        needs: students.filter(
          (student) =>
            student.school_id === school.school_id &&
            planStep(student, gradesOf).step === "needs",
        ).length,
      };
    }),
  };
}

export type ThisYear = { days: string[]; closes_on: string | null };

/** This year's school days, and when its last grades close. */
export async function loadThisYear(districtId: string): Promise<ThisYear> {
  const { rows } = await query<ThisYear>(
    `SELECT ARRAY(SELECT day::text FROM public.school_days
         WHERE district_id = $1 AND school_year = ${THIS_YEAR} ORDER BY day)
         AS days,
       (SELECT max(closes_on)::text FROM public.grading_periods
         WHERE district_id = $1 AND school_year = ${THIS_YEAR}) AS closes_on`,
    [districtId],
  );
  return rows[0];
}
