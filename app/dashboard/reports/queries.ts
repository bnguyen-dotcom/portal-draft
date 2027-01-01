import type { Dimension, ReportId } from "./catalog";
import type { Options } from "./options";

/** What a report's query can use. */
export type Context = {
  options: Options;
  /** The chosen school year, and the one before it. */
  year: string;
  lastYear: string;
  /** Today, so days that haven't happened yet don't count. */
  day: string;
  /** Adds a value to the query and returns its place, such as "$3". */
  add: (value: unknown) => string;
  /** Teachers' reports only cover their own classes. */
  ownTeachers: string[] | null;
  /** Conditions for the schools and classes this person may see. */
  seesSchool: (column: string) => string;
  seesClass: (table: string) => string;
};

export type Query = {
  /**
   * Rows of student_uuid, cat, ser, num and den: what each student adds to a
   * bar (cat) and to one of its parts (ser). It can read from `pop`, which has
   * the students the filters leave.
   */
  sql: string;
  /** The school years `pop` needs. */
  years: string[] | "all";
  /** For rows about whole groups, which count themselves in `size`. */
  isGrouped?: boolean;
};

const other = (column: string) => `coalesce(${column}, 'Not recorded')`;
/** SQL for what's known about a student in `pop`. */
export const studentDimensions: Partial<Record<Dimension, string>> = {
  school: "p.school_name",
  grade: "p.grade_level",
  gender: `CASE p.gender WHEN 'F' THEN 'Girls' WHEN 'M' THEN 'Boys'
    WHEN 'X' THEN 'Nonbinary' ELSE 'Not recorded' END`,
  ethnicity: other("p.ethnicity"),
  language: other("p.home_language"),
  learner: `CASE p.english_learner WHEN 'learner' THEN 'English learner'
    WHEN 'reclassified' THEN 'Reclassified as fluent'
    WHEN 'english_only' THEN 'English only' ELSE 'Not recorded' END`,
  income: `CASE p.low_income WHEN true THEN 'Low-income'
    WHEN false THEN 'Not low-income' ELSE 'Not recorded' END`,
  disability: `CASE p.has_disability WHEN true THEN 'Has a disability'
    WHEN false THEN 'No disability' ELSE 'Not recorded' END`,
  year: "p.school_year",
};

const fullDay = `a.kind IN ('excused', 'unexcused', 'out_suspension', 'study_no_credit')`;
const present = `p.entry_date AND coalesce(p.exit_date, 'infinity')`;
const highSchool = "p.grade_level IN ('9', '10', '11', '12')";
/** Credits a student had earned before the year in `pop` began. */
const creditsBefore = `coalesce((
  SELECT sum(c.credits) FROM public.student_classes g
  JOIN public.classes c USING (class_id)
  WHERE g.student_uuid = p.student_uuid AND g.final_grade >= 60
    AND c.school_year < p.school_year), 0)`;
/** How many credits a student should have by the start of a grade. */
const creditsDue = "6 * (p.grade_level::int - 9)";
/** The last year a test was given, up to the chosen one. */
const lastTest = (test: string, year: string, before = "") => `(
  SELECT max(school_year) FROM public.test_results
  WHERE test = '${test}' AND school_year <= ${year} ${before})`;

/** The query for a report. Its columns come from this file, not the request. */
export function queryFor(id: ReportId, context: Context): Query {
  const { options, year, lastYear, day, add, ownTeachers } = context;
  const { by, split, pick } = options;
  const years = split === "year" ? [year, lastYear] : [year];
  /** SQL for a dimension, from the student or from what the report adds. */
  const from = (name: string, extra: Partial<Record<Dimension, string>> = {}) =>
    extra[name as Dimension] ??
    studentDimensions[name as Dimension] ??
    "'All students'";
  const taught = `public.student_classes g
    JOIN public.classes c USING (class_id)
    JOIN public.teachers t USING (teacher_id)`;
  // Only called where it's used, so it doesn't add a value for nothing.
  const isTaught = () => `g.student_uuid = p.student_uuid AND g.left_on IS NULL
    AND c.school_year = p.school_year AND c.school_id = p.school_id
    ${ownTeachers ? `AND c.teacher_id = ANY (${add(ownTeachers)}::uuid[])` : ""}`;
  const classDimensions = {
    course: "c.course_name",
    class: `c.course_name || coalesce(', period ' || c.period, '')
      || ' (' || t.last_name || ')'`,
    teacher: "t.last_name || ', ' || t.first_name",
    period: "c.period::text",
  };

  switch (id) {
    case "attendance-rate":
    case "ada": {
      const isAda = id === "ada";
      const cat = by === "week" ? "d.week::text" : "to_char(d.day, 'MM')";
      return {
        years,
        sql: `SELECT p.student_uuid, ${cat} AS cat, ${from(split)} AS ser,
            (count(*) - count(a.day))::numeric
              ${isAda ? "/ d.month_days" : ""} AS num,
            ${isAda ? "NULL::numeric" : "count(*)::numeric"} AS den
          FROM pop p
          JOIN (
            SELECT *, dense_rank() OVER (PARTITION BY district_id, school_year
                ORDER BY date_trunc('week', day)) AS week,
              count(*) OVER (PARTITION BY district_id, school_year,
                to_char(day, 'YYYY-MM')) AS month_days
            FROM public.school_days WHERE day <= ${add(day)}::date
              AND school_year IN (SELECT DISTINCT school_year FROM pop)
          ) d ON d.district_id = p.district_id
            AND d.school_year = p.school_year AND d.day BETWEEN ${present}
          LEFT JOIN public.absences a ON a.student_uuid = p.student_uuid
            AND a.day = d.day AND ${fullDay}
          GROUP BY p.student_uuid, 2, 3 ${isAda ? ", d.month_days" : ""}`,
      };
    }
    case "chronic":
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by)} AS cat, ${from(split)} AS ser,
            (x.missed * 10 >= x.days)::int AS num, 1 AS den
          FROM pop p JOIN LATERAL (
            SELECT count(*) AS days, count(a.day) AS missed
            FROM public.school_days d
            LEFT JOIN public.absences a ON a.student_uuid = p.student_uuid
              AND a.day = d.day AND ${fullDay}
            WHERE d.district_id = p.district_id
              AND d.school_year = p.school_year
              AND d.day <= ${add(day)}::date AND d.day BETWEEN ${present}
          ) x ON x.days > 0`,
      };
    case "absence-heat":
      return {
        years,
        sql: `SELECT x.student_uuid, x.weekday AS cat, n::text AS ser,
            (x.whole + coalesce((SELECT count(*) FROM unnest(x.parts) v
              WHERE v = n), 0))::numeric AS num, x.days::numeric AS den
          FROM (
            SELECT p.student_uuid, extract(isodow FROM d.day)::text AS weekday,
              count(*) AS days, count(a.day) FILTER (WHERE ${fullDay}) AS whole,
              string_to_array(string_agg(array_to_string(a.periods, ','), ',')
                FILTER (WHERE a.periods IS NOT NULL), ',')::int[] AS parts
            FROM pop p
            JOIN public.school_days d ON d.district_id = p.district_id
              AND d.school_year = p.school_year
              AND d.day <= ${add(day)}::date AND d.day BETWEEN ${present}
            LEFT JOIN public.absences a ON a.student_uuid = p.student_uuid
              AND a.day = d.day
            WHERE p.grade_level IN ('6', '7', '8', '9', '10', '11', '12')
            GROUP BY 1, 2
          ) x CROSS JOIN generate_series(1, 6) n`,
      };
    case "tardies": {
      const extra = {
        period: "n::text",
        weekday: "extract(isodow FROM a.day)::text",
      };
      const part = `CASE a.kind WHEN 'part_unexcused' THEN 'Late or cut'
        ELSE 'Excused' END`;
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by, extra)} AS cat,
            ${split === "none" ? part : from(split)} AS ser,
            1 AS num, NULL::numeric AS den
          FROM pop p JOIN public.absences a ON a.student_uuid = p.student_uuid
            AND a.kind IN ('part_excused', 'part_unexcused')
            AND a.day BETWEEN ${present}
            -- Families' absences are saved ahead once the office approves them.
            AND a.day <= ${add(day)}::date
          JOIN public.school_days d ON d.district_id = p.district_id
            AND d.day = a.day AND d.school_year = p.school_year
          CROSS JOIN LATERAL unnest(a.periods) n`,
      };
    }
    case "df-rates": {
      const grade = {
        fall: "g.fall_grade",
        spring: "g.spring_grade",
        "": "coalesce(g.final_grade, g.spring_grade, g.fall_grade)",
      }[options.term as "fall" | "spring" | ""];
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by, classDimensions)} AS cat,
            ${from(split)} AS ser, (${grade} < 70)::int AS num, 1 AS den
          FROM pop p JOIN ${taught} ON ${isTaught()}
          WHERE c.grading_scale = 'percent' AND ${grade} IS NOT NULL`,
      };
    }
    case "gpa":
      return {
        years,
        sql: `SELECT p.student_uuid,
            least(floor(x.gpa * 2) / 2, 3.5)::numeric(2, 1)::text AS cat,
            ${from(split)} AS ser, 1 AS num, NULL::numeric AS den
          FROM pop p JOIN LATERAL (
            SELECT sum(c.credits * CASE WHEN g.final_grade >= 90 THEN 4
                WHEN g.final_grade >= 80 THEN 3 WHEN g.final_grade >= 70 THEN 2
                WHEN g.final_grade >= 60 THEN 1 ELSE 0 END) / sum(c.credits)
              AS gpa
            FROM public.student_classes g JOIN public.classes c USING (class_id)
            WHERE g.student_uuid = p.student_uuid AND c.credits > 0
              AND g.final_grade IS NOT NULL AND c.school_year <= p.school_year
          ) x ON x.gpa IS NOT NULL
          WHERE ${highSchool} AND p.is_enrolled`,
      };
    case "missing":
      return {
        years,
        sql: `SELECT p.student_uuid, '' AS cat, '' AS ser, count(*) AS num,
            NULL::numeric AS den, -count(*) AS place
          FROM pop p JOIN ${taught} ON ${isTaught()}
          JOIN public.assignments a ON a.class_id = c.class_id
            ${options.term ? `AND a.term = ${add(options.term)}` : ""}
          JOIN public.assignment_scores s ON s.assignment_id = a.assignment_id
            AND s.student_uuid = p.student_uuid AND s.status = 'missing'
          GROUP BY 1`,
      };
    case "credits":
      return {
        years,
        sql: `SELECT p.student_uuid, '' AS cat, '' AS ser,
            ${creditsBefore} AS num, 24 AS den,
            ${creditsBefore} - ${creditsDue} AS place
          FROM pop p WHERE ${highSchool} AND p.is_enrolled`,
      };
    case "on-track":
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by)} AS cat, ${from(split)} AS ser,
            (${creditsBefore} >= ${creditsDue})::int AS num, 1 AS den
          FROM pop p WHERE ${highSchool} AND p.is_enrolled`,
      };
    case "a-g":
      return {
        years,
        // Extra years of A to F count as the elective, G.
        sql: `SELECT p.student_uuid, ${from(by)} AS cat, ${from(split)} AS ser,
            (x.a >= 2 AND x.b >= 4 AND x.c >= 3 AND x.d >= 2 AND x.e >= 2
              AND x.f >= 1 AND x.total >= 15)::int AS num, 1 AS den
          FROM pop p CROSS JOIN LATERAL (
            SELECT count(*) FILTER (WHERE o.ag_category = 'A') AS a,
              count(*) FILTER (WHERE o.ag_category = 'B') AS b,
              count(*) FILTER (WHERE o.ag_category = 'C') AS c,
              count(*) FILTER (WHERE o.ag_category = 'D') AS d,
              count(*) FILTER (WHERE o.ag_category = 'E') AS e,
              count(*) FILTER (WHERE o.ag_category = 'F') AS f,
              count(*) AS total
            FROM public.student_classes g
            JOIN public.classes k USING (class_id)
            JOIN public.courses o ON o.district_id = p.district_id
              AND o.course_name = k.course_name AND o.ag_category IS NOT NULL
            WHERE g.student_uuid = p.student_uuid AND g.left_on IS NULL
              AND k.credits > 0 AND (g.final_grade >= 70
                OR (g.final_grade IS NULL AND k.school_year = p.school_year))
          ) x WHERE p.grade_level = '12' AND p.is_enrolled`,
      };
    case "ap-enrollment":
      return {
        years,
        sql: `SELECT DISTINCT p.student_uuid, ${from(by, classDimensions)} AS cat,
            ${from(split)} AS ser, 1 AS num, NULL::numeric AS den
          FROM pop p JOIN ${taught} ON ${isTaught()}
          JOIN public.courses o ON o.district_id = p.district_id
            AND o.course_name = c.course_name AND o.is_ap`,
      };
    case "caaspp":
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by)} AS cat, r.level::text AS ser,
            1 AS num, NULL::numeric AS den
          FROM pop p JOIN public.test_results r USING (student_uuid)
          WHERE p.is_enrolled AND r.test = 'CAASPP'
            AND r.subject = ${add(pick)} AND r.school_year = ${lastTest("CAASPP", add(year))}`,
      };
    case "growth": {
      const last = lastTest("CAASPP", add(year));
      return {
        years,
        sql: `SELECT p.student_uuid, r.school_year AS cat, ${from(split)} AS ser,
            r.score AS num, 1 AS den
          FROM pop p JOIN public.test_results r USING (student_uuid)
          WHERE p.is_enrolled AND r.test = 'CAASPP'
            AND r.subject = ${add(pick)} AND r.school_year IN (${last},
              ${lastTest("CAASPP", add(year), `AND school_year < ${last}`)})
            AND (SELECT count(*) FROM public.test_results x
              WHERE x.student_uuid = r.student_uuid AND x.test = 'CAASPP'
                AND x.subject = r.subject AND x.school_year IN (${last},
                  ${lastTest("CAASPP", add(year), `AND school_year < ${last}`)})
              ) = 2`,
      };
    }
    case "elpac":
      return {
        years: by === "year" ? "all" : years,
        sql: `SELECT p.student_uuid, ${from(by)} AS cat, r.level::text AS ser,
            1 AS num, NULL::numeric AS den
          FROM pop p JOIN public.test_results r USING (student_uuid)
          WHERE p.is_enrolled AND r.test = 'ELPAC' AND r.subject = 'Overall' AND r.school_year =
            ${by === "year" ? "p.school_year" : lastTest("ELPAC", add(year))}`,
      };
    case "reclassified": {
      const starts = "make_date(left(p.school_year, 4)::int, 7, 1)";
      return {
        years: "all",
        sql: `SELECT p.student_uuid, p.school_year AS cat, ${from(split)} AS ser,
            coalesce(p.reclassified_on < ${starts} + interval '1 year',
              false)::int AS num, 1 AS den
          FROM pop p WHERE p.english_learner = 'learner'
            OR (p.english_learner = 'reclassified'
              AND p.reclassified_on >= ${starts})`,
      };
    }
    case "graduation":
      return {
        years,
        isGrouped: true,
        sql: `SELECT NULL::uuid AS student_uuid, r.school_year AS cat, v.ser,
            v.num, r.students AS den, r.students AS size
          FROM public.cohort_results r CROSS JOIN LATERAL (VALUES
            ('On track in grade 11', r.on_track), ('Graduated', r.graduated),
            ('Dropped out', r.dropped_out)) v(ser, num)
          WHERE r.school_year <= ${add(year)}
            AND (${add(options.school)} = '' OR r.school_id = ${add(options.school)})
            AND ${context.seesSchool("r.school_id")}`,
      };
    case "ap-pass":
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by, { course: "r.subject" })} AS cat,
            ${from(split)} AS ser, (r.level >= 3)::int AS num, 1 AS den
          FROM pop p JOIN public.test_results r USING (student_uuid)
          WHERE p.is_enrolled AND r.test = 'AP' AND r.school_year = ${lastTest("AP", add(year))}`,
      };
    case "readiness":
      return {
        years,
        sql: `SELECT p.student_uuid, v.cat, ${from(split)} AS ser,
            v.is_done::int AS num, 1 AS den
          FROM pop p JOIN public.student_details x USING (student_uuid)
          CROSS JOIN LATERAL (VALUES
            ('FAFSA sent', x.fafsa_sent_on IS NOT NULL),
            ('Career pathway finished', x.pathway_done)) v(cat, is_done)
          WHERE p.grade_level = '12' AND p.is_enrolled`,
      };
    case "behavior": {
      const extra = {
        place: "b.place",
        weekday: "extract(isodow FROM b.day)::text",
        period: "coalesce(b.period::text, 'Outside class')",
        month: "to_char(b.day, 'MM')",
      };
      const kept = {
        referral: "AND b.action = 'referral'",
        suspension: "AND b.action <> 'referral'",
      }[pick];
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by, extra)} AS cat, b.kind AS ser,
            1 AS num, NULL::numeric AS den
          FROM pop p JOIN public.behavior_incidents b USING (student_uuid)
          JOIN public.school_days d ON d.district_id = p.district_id
            AND d.day = b.day AND d.school_year = p.school_year
          WHERE b.school_id = p.school_id ${kept ?? ""}`,
      };
    }
    case "interventions":
      return {
        years,
        sql: `SELECT p.student_uuid, v.cat, i.kind AS ser, v.num, 1 AS den
          FROM pop p JOIN public.interventions i USING (student_uuid)
          CROSS JOIN LATERAL (VALUES ('Before', i.before_value),
            ('After', i.after_value)) v(cat, num)
          WHERE i.after_value IS NOT NULL AND i.started_on
            BETWEEN make_date(left(p.school_year, 4)::int, 7, 1)
            AND make_date(right(p.school_year, 4)::int, 6, 30)`,
      };
    case "caseload":
      return {
        years,
        sql: `SELECT p.student_uuid, x.counselor AS cat, ${from(split)} AS ser,
            1 AS num, NULL::numeric AS den
          FROM pop p JOIN public.student_details x USING (student_uuid)
          WHERE x.counselor IS NOT NULL AND p.is_enrolled`,
      };
    case "enrollment":
      return {
        years: "all",
        sql: `SELECT p.student_uuid, p.school_year AS cat, ${from(split)} AS ser,
            1 AS num, NULL::numeric AS den
          FROM pop p WHERE p.is_enrolled`,
      };
    case "moves":
      return {
        years,
        sql: `SELECT p.student_uuid, v.cat, v.ser, 1 AS num, NULL::numeric AS den
          FROM pop p CROSS JOIN LATERAL (VALUES
            ('Joined in ' || to_char(p.entry_date, 'FMMonth'), 'Joined',
              p.entry_date > 14 + (SELECT min(day) FROM public.school_days d
                WHERE d.district_id = p.district_id
                  AND d.school_year = p.school_year)),
            (coalesce(p.exit_reason, 'No reason given'), 'Left',
              NOT p.is_enrolled)) v(cat, ser, has_moved)
          WHERE v.has_moved`,
      };
    case "class-size":
      return {
        years,
        // Each student adds a share of a class, so the total is the classes.
        sql: `SELECT p.student_uuid, ${from(by, classDimensions)} AS cat,
            ${from(split)} AS ser, 1 AS num, 1.0 / count(*) OVER (
              PARTITION BY c.class_id) AS den
          FROM pop p JOIN ${taught} ON ${isTaught()}`,
      };
    case "seats":
      return {
        years,
        isGrouped: true,
        sql: `SELECT NULL::uuid AS student_uuid, ${from(by, {
          ...classDimensions,
          school: "sc.school_name",
        })} AS cat, v.ser, v.num, NULL::numeric AS den, 0 AS size
          FROM public.classes c
          JOIN public.teachers t USING (teacher_id)
          JOIN public.schools sc ON sc.school_id = c.school_id
          CROSS JOIN LATERAL (SELECT count(*) AS taken
            FROM public.student_classes g
            WHERE g.class_id = c.class_id AND g.left_on IS NULL) x
          CROSS JOIN LATERAL (VALUES ('Taken', x.taken),
            ('Open', greatest(c.seat_limit - x.taken, 0))) v(ser, num)
          WHERE c.seat_limit IS NOT NULL AND c.school_year = ${add(year)}
            AND (${add(options.school)} = '' OR c.school_id = ${add(options.school)})
            AND ${context.seesClass("c")}`,
      };
    case "requests":
      return {
        years,
        sql: `SELECT p.student_uuid, ${from(by, { course: "r.course_name" })} AS cat,
            ${from(split)} AS ser, 1 AS num, NULL::numeric AS den
          FROM pop p JOIN public.course_requests r
            ON r.student_uuid = p.student_uuid AND r.school_id = p.school_id
            AND r.school_year = p.school_year
          WHERE NOT r.is_met`,
      };
  }
}
