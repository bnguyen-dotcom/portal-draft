import { query } from "./db";

export type YearSummary = {
  student_uuid: string;
  school_id: string;
  grade_level: string;
  /** School days the student was enrolled, whether or not they came. */
  expected: number;
  excused: number;
  unexcused: number;
  out_suspension: number;
  in_suspension: number;
  study_credit: number;
  study_no_credit: number;
  part_unexcused: number;
};

export type StudentSummary = YearSummary & {
  student_id: string;
  local_id: string | null;
  first_name: string;
  last_name: string;
  school_name: string;
};

export type District = {
  district_id: string;
  district_name: string;
  state_code: string | null;
};
export type School = {
  school_id: string;
  school_name: string;
  district_id: string;
  state_code: string | null;
};

export async function loadDistrictsAndSchools() {
  const [districts, schools] = await Promise.all([
    query<District>(
      `SELECT district_id, district_name, state_code FROM public.districts
       ORDER BY district_name, district_id`,
    ),
    query<School>(
      `SELECT school_id, school_name, district_id, state_code
       FROM public.schools ORDER BY school_name, school_id`,
    ),
  ]);
  return { districts: districts.rows, schools: schools.rows };
}

/** The district's school days, grouped by school year, newest year first. */
export async function loadCalendar(districtId: string) {
  const { rows } = await query<{ school_year: string; days: string[] }>(
    `SELECT school_year, array_agg(day::text ORDER BY day) AS days
     FROM public.school_days WHERE district_id = $1
     GROUP BY school_year ORDER BY school_year DESC`,
    [districtId],
  );
  return new Map(rows.map((row) => [row.school_year, row.days]));
}

/** Day counts for each student at each school, up to and including `to`. */
export async function loadSummaries({
  districtId,
  schoolYear,
  schoolId,
  studentId,
  teacherId,
  to,
}: {
  districtId: string;
  schoolYear: string;
  schoolId?: string;
  studentId?: string;
  /** Only students in a class with this teacher that year, unless they left it. */
  teacherId?: string;
  to: string;
}) {
  const { rows } = await query<StudentSummary>(
    `WITH enrolled AS (
       SELECT student_uuid, school_id, grade_level, entry_date,
         least(coalesce(exit_date, 'infinity'), $4::date) AS last_date
       FROM public.enrollments e
       WHERE district_id = $1 AND school_year = $2
         AND ($3::text IS NULL OR school_id = $3)
         AND ($5::uuid IS NULL OR student_uuid = $5)
         AND ($6::uuid IS NULL OR EXISTS (
           SELECT 1 FROM public.student_classes g
           JOIN public.classes c USING (class_id)
           WHERE g.student_uuid = e.student_uuid AND g.left_on IS NULL
             AND c.teacher_id = $6
             AND c.school_id = e.school_id AND c.school_year = e.school_year))
     ), spans AS (
       SELECT x.entry_date, x.last_date, count(d.day)::int AS days
       FROM (SELECT DISTINCT entry_date, last_date FROM enrolled) x
       LEFT JOIN public.school_days d ON d.district_id = $1
         AND d.school_year = $2 AND d.day BETWEEN x.entry_date AND x.last_date
       GROUP BY x.entry_date, x.last_date
     ), expected AS (
       SELECT student_uuid, school_id, max(grade_level) AS grade_level,
         sum(days)::int AS expected
       FROM enrolled JOIN spans USING (entry_date, last_date)
       GROUP BY student_uuid, school_id
     ), missed AS (
       SELECT e.student_uuid, e.school_id,
         count(*) FILTER (WHERE kind = 'excused')::int AS excused,
         count(*) FILTER (WHERE kind = 'unexcused')::int AS unexcused,
         count(*) FILTER (WHERE kind = 'out_suspension')::int AS out_suspension,
         count(*) FILTER (WHERE kind = 'in_suspension')::int AS in_suspension,
         count(*) FILTER (WHERE kind = 'study_credit')::int AS study_credit,
         count(*) FILTER (WHERE kind = 'study_no_credit')::int AS study_no_credit,
         count(*) FILTER (WHERE kind = 'part_unexcused')::int AS part_unexcused
       FROM enrolled e JOIN public.absences a
         ON a.student_uuid = e.student_uuid
         AND a.day BETWEEN e.entry_date AND e.last_date
       -- Absences saved before a day was turned into a day off don't count.
       JOIN public.school_days d ON d.district_id = $1 AND d.day = a.day
       GROUP BY e.student_uuid, e.school_id
     )
     SELECT x.*, s.student_id, s.local_id, s.first_name, s.last_name,
       sc.school_name,
       coalesce(m.excused, 0) AS excused,
       coalesce(m.unexcused, 0) AS unexcused,
       coalesce(m.out_suspension, 0) AS out_suspension,
       coalesce(m.in_suspension, 0) AS in_suspension,
       coalesce(m.study_credit, 0) AS study_credit,
       coalesce(m.study_no_credit, 0) AS study_no_credit,
       coalesce(m.part_unexcused, 0) AS part_unexcused
     FROM expected x
     JOIN public.students s ON s.id = x.student_uuid
     JOIN public.schools sc USING (school_id)
     LEFT JOIN missed m USING (student_uuid, school_id)
     WHERE x.expected > 0
     ORDER BY sc.school_name, x.school_id, s.last_name, s.first_name, s.id`,
    [
      districtId,
      schoolYear,
      schoolId ?? null,
      to,
      studentId ?? null,
      teacherId ?? null,
    ],
  );
  return rows;
}

/** One student's day counts for every year they were enrolled, newest first. */
export async function loadStudentSummaries(studentId: string, to: string) {
  const { rows } = await query<{ district_id: string; school_year: string }>(
    `SELECT district_id, school_year FROM public.enrollments
     WHERE student_uuid = $1 GROUP BY district_id, school_year
     ORDER BY max(entry_date) DESC`,
    [studentId],
  );
  const years = await Promise.all(
    rows.map(async ({ district_id, school_year }) => {
      const summaries = await loadSummaries({
        districtId: district_id,
        schoolYear: school_year,
        studentId,
        to,
      });
      return summaries.map((summary) => ({ ...summary, school_year }));
    }),
  );
  return years.flat();
}

/** Days in the regular classroom for all or part of the day. */
export const attendedInPerson = (row: YearSummary) =>
  row.expected -
  row.excused -
  row.unexcused -
  row.out_suspension -
  row.in_suspension -
  row.study_credit -
  row.study_no_credit;

/** Days that count toward average daily attendance (ADA). */
export const daysForAda = (row: YearSummary) =>
  attendedInPerson(row) + row.in_suspension + row.study_credit;

export const daysAbsent = (row: YearSummary) => row.expected - daysForAda(row);

/** Absent 10% or more of the days enrolled (Education Code 60901). */
export const isChronicallyAbsent = (row: YearSummary) =>
  row.expected > 0 && daysAbsent(row) / row.expected >= 0.1;

/**
 * Three or more unexcused full days, or unexcused stretches of over 30
 * minutes, in one school year (Education Code 48260).
 */
export const isTruant = (row: YearSummary) =>
  row.unexcused + row.part_unexcused >= 3;

/** The grade spans the state uses for ADA. */
export const gradeSpans = ["TK/K–3", "4–6", "7–8", "9–12"] as const;
export function gradeSpan(grade: string): (typeof gradeSpans)[number] {
  const number = Number(grade);
  if (number >= 9) return "9–12";
  if (number >= 7) return "7–8";
  if (number >= 4) return "4–6";
  return "TK/K–3";
}

export const percent = (part: number, whole: number) =>
  whole > 0 ? `${((part / whole) * 100).toFixed(1)}%` : "—";
