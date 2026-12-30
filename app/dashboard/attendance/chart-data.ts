import { query } from "../../lib/db";
import { isUuid } from "../../lib/uuid";
import {
  type ChartQuery,
  type ChartResult,
  type ChartRow,
  gradeLabel,
  type Grouping,
  isGrouping,
} from "./chart-options";

const DAY = 24 * 60 * 60 * 1000;

export type ChartTeacher = {
  teacher_id: string;
  school_id: string;
  name: string;
};

export async function loadTeachers(districtId: string) {
  const { rows } = await query<ChartTeacher>(
    `SELECT teacher_id, school_id, last_name || ', ' || first_name AS name
     FROM public.teachers WHERE district_id = $1
     ORDER BY last_name, first_name, teacher_id`,
    [districtId],
  );
  return rows;
}

/** Returns a message if the request can't be charted. */
function findProblem(input: ChartQuery) {
  const isDay = (value: unknown) =>
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    new Date(`${value}T00:00:00Z`).getTime() > 0 &&
    new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);
  if (
    !input ||
    !isGrouping(input.groupBy) ||
    [input.districtId, input.schoolId, input.grade, input.teacherId].some(
      (value) => typeof value !== "string",
    ) ||
    (input.teacherId && !isUuid(input.teacherId))
  ) {
    return "That request isn't valid.";
  }
  if (!isDay(input.from) || !isDay(input.to)) return "Choose both dates.";
  if (input.from > input.to) return "The first date must be before the last.";
  if (
    input.groupBy === "day" &&
    Date.parse(input.to) - Date.parse(input.from) > 366 * DAY
  ) {
    return "Choose a year or less to plot by day, or plot by week instead.";
  }
  return null;
}

// Each student's time at a school, cut down to the chosen dates and filters.
const enrolled = `enrolled AS MATERIALIZED (
  SELECT e.student_uuid, e.school_id, e.school_year, e.grade_level,
    greatest(e.entry_date, $2::date) AS first_date,
    least(coalesce(e.exit_date, 'infinity'), $3::date) AS last_date
  FROM public.enrollments e
  WHERE e.district_id = $1 AND e.entry_date <= $3::date
    AND coalesce(e.exit_date, 'infinity') >= $2::date
    AND ($4 = '' OR e.school_id = $4)
    AND ($5 = '' OR e.grade_level = $5)
    AND ($6 = '' OR EXISTS (
      SELECT 1 FROM public.student_classes sc
      JOIN public.classes c USING (class_id)
      WHERE sc.student_uuid = e.student_uuid AND sc.left_on IS NULL
        AND c.teacher_id = nullif($6, '')::uuid
        AND c.school_year = e.school_year AND c.school_id = e.school_id
    ))
)`;

// Every full-day absence in that time.
const missed = `missed AS (
  SELECT e.student_uuid, e.school_id, e.school_year, a.day, a.kind, a.reason
  FROM enrolled e
  JOIN public.absences a ON a.student_uuid = e.student_uuid
    AND a.day BETWEEN e.first_date AND e.last_date
  JOIN public.school_days d ON d.district_id = $1 AND d.day = a.day
    AND d.school_year = e.school_year
  WHERE a.kind IN ('excused', 'unexcused', 'out_suspension', 'study_no_credit')
)`;

const kindCounts = `
  count(*) FILTER (WHERE kind = 'excused')::int AS excused,
  count(*) FILTER (WHERE kind = 'unexcused')::int AS unexcused,
  count(*) FILTER (WHERE kind = 'out_suspension')::int AS out_suspension,
  count(*) FILTER (WHERE kind = 'study_no_credit')::int AS study_no_credit`;

const timeKeys = {
  day: "day::text",
  week: "date_trunc('week', day)::date::text",
  month: "to_char(day, 'YYYY-MM')",
  weekday: "extract(isodow FROM day)::int::text",
  year: "school_year",
};

const byTime = (key: string) => `
  WITH ${enrolled}, ${missed}, spans AS (
    SELECT first_date, last_date, school_year, count(*) AS students
    FROM enrolled GROUP BY 1, 2, 3
  ), expected AS (
    SELECT ${key} AS key, sum(students)::int AS expected
    FROM (
      SELECT d.day, d.school_year, s.students FROM spans s
      JOIN public.school_days d ON d.district_id = $1
        AND d.school_year = s.school_year
        AND d.day BETWEEN s.first_date AND s.last_date
    ) x GROUP BY 1
  ), counts AS (
    SELECT ${key} AS key, ${kindCounts} FROM missed GROUP BY 1
  )
  SELECT key, '' AS label, '' AS title, expected,
    coalesce(excused, 0) AS excused, coalesce(unexcused, 0) AS unexcused,
    coalesce(out_suspension, 0) AS out_suspension,
    coalesce(study_no_credit, 0) AS study_no_credit,
    NULL AS students, NULL AS chronic
  FROM expected LEFT JOIN counts USING (key) ORDER BY key`;

const entityKeys = {
  grade: {
    join: "",
    key: "p.grade_level",
    label: "p.grade_level",
    title: "p.grade_level",
  },
  school: {
    join: "JOIN public.schools s USING (school_id)",
    key: "p.school_id",
    label: "s.school_name",
    title: "s.school_name",
  },
  // A student counts once for each of their teachers that year. Days before
  // they moved to a teacher count for that teacher too.
  teacher: {
    join: `JOIN (
        SELECT DISTINCT sc.student_uuid, c.school_id, c.school_year, c.teacher_id
        FROM public.student_classes sc JOIN public.classes c USING (class_id)
        WHERE c.school_year IN (SELECT DISTINCT school_year FROM enrolled)
          AND sc.left_on IS NULL
          AND ($6 = '' OR c.teacher_id = nullif($6, '')::uuid)
      ) taught USING (student_uuid, school_id, school_year)
      JOIN public.teachers t USING (teacher_id)
      JOIN public.schools s ON s.school_id = p.school_id`,
    key: "teacher_id::text",
    label: "t.last_name || ', ' || t.first_name",
    title: "t.first_name || ' ' || t.last_name || ', ' || s.school_name",
  },
};

const byEntity = ({ join, key, label, title }: (typeof entityKeys)["grade"]) => `
  WITH ${enrolled}, ${missed}, spans AS (
    SELECT x.first_date, x.last_date, x.school_year, count(*)::int AS days
    FROM (SELECT DISTINCT first_date, last_date, school_year FROM enrolled) x
    JOIN public.school_days d ON d.district_id = $1
      AND d.school_year = x.school_year
      AND d.day BETWEEN x.first_date AND x.last_date
    GROUP BY 1, 2, 3
  ), counts AS (
    SELECT student_uuid, school_id, school_year, ${kindCounts}
    FROM missed GROUP BY 1, 2, 3
  ), people AS MATERIALIZED (
    SELECT x.*, coalesce(excused, 0) AS excused,
      coalesce(unexcused, 0) AS unexcused,
      coalesce(out_suspension, 0) AS out_suspension,
      coalesce(study_no_credit, 0) AS study_no_credit
    FROM (
      SELECT student_uuid, school_id, school_year,
        max(grade_level) AS grade_level, sum(days)::int AS expected
      FROM enrolled JOIN spans USING (first_date, last_date, school_year)
      GROUP BY 1, 2, 3
    ) x LEFT JOIN counts USING (student_uuid, school_id, school_year)
  )
  SELECT ${key} AS key, ${label} AS label, ${title} AS title,
    sum(expected)::int AS expected, sum(excused)::int AS excused,
    sum(unexcused)::int AS unexcused,
    sum(out_suspension)::int AS out_suspension,
    sum(study_no_credit)::int AS study_no_credit,
    count(DISTINCT student_uuid)::int AS students,
    count(DISTINCT student_uuid) FILTER (WHERE
      (excused + unexcused + out_suspension + study_no_credit) * 10 >= expected
    )::int AS chronic
  FROM people p ${join}
  GROUP BY 1, 2, 3 ORDER BY 2, 1`;

const byReason = `
  WITH ${enrolled}, ${missed}, named AS (
    SELECT kind, CASE kind
      WHEN 'excused' THEN coalesce(reason, 'Excused, no reason given')
      WHEN 'unexcused' THEN 'Unexcused'
      WHEN 'out_suspension' THEN 'Suspended out of school'
      ELSE 'Independent study, no credit' END AS key
    FROM missed
  )
  SELECT key, key AS label, key AS title, 0 AS expected, ${kindCounts},
    NULL AS students, NULL AS chronic
  FROM named GROUP BY key ORDER BY key`;

function sqlFor(groupBy: Grouping) {
  if (groupBy === "reason") return byReason;
  if (groupBy === "grade" || groupBy === "school" || groupBy === "teacher") {
    return byEntity(entityKeys[groupBy]);
  }
  return byTime(timeKeys[groupBy]);
}

const weekdays = [
  "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
];

const formatDate = (day: string, options: Intl.DateTimeFormatOptions) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", {
    ...options,
    timeZone: "UTC",
  });

/** Fills in readable names for groups that are dates, weekdays or grades. */
function withNames(row: ChartRow, groupBy: Grouping, isLong: boolean): ChartRow {
  const { key } = row;
  switch (groupBy) {
    case "day":
    case "week": {
      const title = formatDate(key, {
        month: "short",
        day: "numeric",
        year: "numeric",
        ...(groupBy === "day" && { weekday: "short" }),
      });
      return {
        ...row,
        label: formatDate(
          key,
          isLong
            ? { month: "short", year: "numeric" }
            : { month: "short", day: "numeric" },
        ),
        title: groupBy === "week" ? `Week of ${title}` : title,
      };
    }
    case "month":
      return {
        ...row,
        label: formatDate(`${key}-01`, { month: "short", year: "numeric" }),
        title: formatDate(`${key}-01`, { month: "long", year: "numeric" }),
      };
    case "weekday": {
      const name = weekdays[Number(key) - 1];
      return { ...row, label: name, title: name };
    }
    case "year":
      return { ...row, label: key, title: key };
    case "grade":
      return { ...row, label: gradeLabel(key), title: gradeLabel(key) };
    default:
      return row;
  }
}

/** Loads attendance totals for each group. The caller must check sign-in. */
export async function loadChartData(
  input: ChartQuery,
  today: string,
): Promise<ChartResult> {
  const problem = findProblem(input);
  if (problem) return { error: problem };

  const { districtId, groupBy, from, schoolId, grade, teacherId } = input;
  // Days that haven't happened yet would count as attended.
  const to = input.to < today ? input.to : today;
  try {
    const { rows } = await query<ChartRow>(sqlFor(groupBy), [
      districtId, from, to, schoolId, grade, teacherId,
    ]);
    if (groupBy === "grade") {
      rows.sort((a, b) => (Number(a.key) || 0) - (Number(b.key) || 0));
    }
    const isLong = Date.parse(to) - Date.parse(from) > 400 * DAY;
    return {
      groupBy,
      rows: rows.map((row) => withNames(row, groupBy, isLong)),
    };
  } catch (error) {
    const { code, message } = error as { code?: string; message: string };
    console.error("Loading the attendance chart failed:", code ?? message);
    return { error: "Couldn't load the chart. Please try again." };
  }
}
