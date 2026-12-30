import { daysAbsent, loadStudentSummaries } from "../../../../lib/attendance";
import { query } from "../../../../lib/db";
import { formatGrade, type GradedClass } from "../grades";
import { startStudentPdf } from "../student-pdf";

type ReportClass = GradedClass & {
  school_name: string;
  grade_level: string | null;
  course_name: string;
  period: number | null;
  teacher: string;
  fall_grade: number | null;
  spring_grade: number | null;
  fall_comment: string | null;
  spring_comment: string | null;
};

const formatLevel = (level: string | null) =>
  level === null ? null : level === "K" ? "Kindergarten" : `Grade ${level}`;

/**
 * Builds a student's report card for a school year, or for their latest one.
 * Returns null if they had no classes. Check access before calling it.
 */
export async function buildReportCard(
  id: string,
  {
    year,
    today,
    showAttendance,
  }: { year: string | null; today: string; showAttendance: boolean },
) {
  const { rows: years } = await query<{
    school_year: string;
    is_current: boolean;
  }>(
    `SELECT c.school_year,
       c.school_year = (SELECT max(school_year) FROM public.classes)
         AS is_current
     FROM public.student_classes g JOIN public.classes c USING (class_id)
     WHERE g.student_uuid = $1 AND ($2::text IS NULL OR c.school_year = $2)
     ORDER BY c.school_year DESC LIMIT 1`,
    [id, year],
  );
  if (years.length === 0) return null;
  const [{ school_year, is_current }] = years;

  const [{ rows: classes }, summaries] = await Promise.all([
    query<ReportClass>(
      `SELECT sc.school_name, c.course_name, c.period, c.grading_scale,
         c.credits, t.first_name || ' ' || t.last_name AS teacher,
         g.fall_grade, g.spring_grade, g.final_grade,
         mf.comment AS fall_comment, ms.comment AS spring_comment,
         (SELECT e.grade_level FROM public.enrollments e
          WHERE e.student_uuid = g.student_uuid
            AND e.school_year = c.school_year AND e.school_id = c.school_id
          ORDER BY e.entry_date DESC LIMIT 1) AS grade_level
       FROM public.student_classes g
       JOIN public.classes c USING (class_id)
       JOIN public.schools sc USING (school_id)
       JOIN public.teachers t USING (teacher_id)
       LEFT JOIN public.grade_comments mf ON mf.class_id = g.class_id
         AND mf.student_uuid = g.student_uuid AND mf.term = 'fall'
       LEFT JOIN public.grade_comments ms ON ms.class_id = g.class_id
         AND ms.student_uuid = g.student_uuid AND ms.term = 'spring'
       WHERE g.student_uuid = $1 AND c.school_year = $2
         -- A class they left is only listed if they were graded there.
         AND (g.left_on IS NULL OR coalesce(g.fall_grade, g.spring_grade,
           g.final_grade) IS NOT NULL OR mf.comment IS NOT NULL
           OR ms.comment IS NOT NULL)
       ORDER BY sc.school_name, c.period, g.left_on NULLS LAST,
         c.class_id`,
      [id, school_year],
    ),
    showAttendance ? loadStudentSummaries(id, today) : [],
  ]);

  const schools = Map.groupBy(classes, (item) => item.school_name);
  const pdf = await startStudentPdf(id, {
    title: `Report Card ${school_year}`,
    lines: [...schools].map(([name, [{ grade_level }]]) =>
      [name, formatLevel(grade_level)].filter(Boolean).join(" · "),
    ),
    today,
  });
  if (!pdf) return null;

  const center = "center" as const;
  for (const [school, list] of schools) {
    pdf.heading(schools.size > 1 ? `Grades at ${school}` : "Grades");
    // Elementary classes have no periods.
    const hasPeriods = list.some((item) => item.period !== null);
    pdf.table(
      [
        ...(hasPeriods
          ? [{ label: "Period", width: 40, align: center }]
          : []),
        { label: hasPeriods ? "Class" : "Subject", width: 150 },
        { label: "Teacher", width: hasPeriods ? 110 : 120 },
        { label: "Fall", width: hasPeriods ? 80 : 90, align: center },
        { label: "Spring", width: hasPeriods ? 80 : 90, align: center },
        { label: "Final", width: hasPeriods ? 80 : 90, align: center },
      ],
      list.map((item) => [
        ...(hasPeriods ? [item.period ?? "—"] : []),
        item.course_name,
        item.teacher,
        formatGrade(item.fall_grade, item.grading_scale),
        formatGrade(item.spring_grade, item.grading_scale),
        formatGrade(item.final_grade, item.grading_scale),
      ]),
    );
  }

  const comments = classes.flatMap((item) =>
    ([
      ["Fall", item.fall_comment],
      ["Spring", item.spring_comment],
    ] as const).flatMap(([term, comment]) =>
      comment
        ? [`${item.course_name}, ${term} (${item.teacher}): ${comment}`]
        : [],
    ),
  );
  if (comments.length > 0) {
    pdf.heading("Teacher comments");
    for (const comment of comments) pdf.paragraph(comment);
  }

  const attendance = summaries.filter(
    (summary) => summary.school_year === school_year,
  );
  if (attendance.length > 0) {
    pdf.heading(is_current ? `Attendance through ${today}` : "Attendance");
    const right = "right" as const;
    pdf.table(
      [
        { label: "School", width: 220 },
        { label: "Days enrolled", width: 80, align: right },
        { label: "Days absent", width: 80, align: right },
        { label: "Excused", width: 80, align: right },
        { label: "Unexcused", width: 80, align: right },
      ],
      attendance.map((summary) => [
        summary.school_name,
        summary.expected,
        daysAbsent(summary),
        summary.excused,
        summary.unexcused,
      ]),
    );
  }

  pdf.heading("What the grades mean");
  if (classes.some((item) => item.grading_scale === "1-4")) {
    pdf.paragraph(
      "4 = Exceeds grade-level standards, 3 = Meets them, 2 = Approaching them, 1 = Needs support.",
    );
  }
  if (classes.some((item) => item.grading_scale === "percent")) {
    pdf.paragraph(
      "A = 90 to 100%, B = 80 to 89%, C = 70 to 79%, D = 60 to 69%, F = below 60%.",
    );
  }
  if (is_current) {
    pdf.paragraph(
      "This school year isn't finished. A dash means there's no grade yet, and grades can change until the school closes the grading period.",
    );
  }
  return pdf.save();
}
