import { query } from "../../../../lib/db";
import { createPdf } from "../../../../lib/pdf";
import { letter, summarizeCredits } from "../grades";

type TranscriptClass = {
  school_year: string;
  school_name: string;
  grade_level: string | null;
  is_current: boolean;
  course_name: string;
  grading_scale: "1-4" | "percent";
  credits: string;
  fall_grade: number | null;
  spring_grade: number | null;
  final_grade: number | null;
  subject: string | null;
  is_ap: boolean;
  ag_category: string | null;
};

const showGrade = (grade: number | null) =>
  grade === null ? "–" : `${letter(grade)} (${grade}%)`;

/** Credits earned in a class: all of them if it was passed. */
const earned = ({ credits, final_grade }: TranscriptClass) =>
  final_grade !== null && letter(final_grade) !== "F" ? Number(credits) : 0;

/**
 * Builds a student's unofficial transcript, or returns null if they have no
 * high school classes. Check access before calling it.
 */
export async function buildTranscript(id: string, today: string) {
  const [students, { rows: classes }] = await Promise.all([
    query<{
      name: string;
      local_id: string | null;
      status: string;
      district_name: string;
      state_code: string | null;
      school: string | null;
    }>(
      `SELECT concat_ws(' ', s.first_name, s.middle_name, s.last_name) AS name,
         s.local_id, s.status, d.district_name, d.state_code, (
           SELECT concat_ws(', ', sc.school_name, sc.city, sc.state)
             || ' · Grade ' || e.grade_level
           FROM public.enrollments e JOIN public.schools sc USING (school_id)
           WHERE e.student_uuid = s.id
           ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1
         ) AS school
       FROM public.students s JOIN public.districts d USING (district_id)
       WHERE s.id = $1`,
      [id],
    ),
    // Only high school classes have credits.
    query<TranscriptClass>(
      `SELECT c.school_year, sc.school_name, c.course_name, c.grading_scale,
         c.credits, g.fall_grade, g.spring_grade, g.final_grade,
         o.subject, coalesce(o.is_ap, false) AS is_ap, o.ag_category,
         c.school_year = (SELECT max(school_year) FROM public.classes)
           AS is_current,
         (SELECT e.grade_level FROM public.enrollments e
          WHERE e.student_uuid = g.student_uuid
            AND e.school_year = c.school_year AND e.school_id = c.school_id
          ORDER BY e.entry_date DESC LIMIT 1) AS grade_level
       FROM public.student_classes g
       JOIN public.classes c USING (class_id)
       JOIN public.schools sc USING (school_id)
       LEFT JOIN public.courses o
         ON o.district_id = sc.district_id AND o.course_name = c.course_name
       WHERE g.student_uuid = $1 AND c.credits IS NOT NULL
       ORDER BY c.school_year, sc.school_name, c.period, c.class_id`,
      [id],
    ),
  ]);
  const student = students.rows[0];
  if (!student || classes.length === 0) return null;

  // No county has code 99, so the sample data uses it.
  const isSample = student.state_code?.startsWith("99");
  const pdf = await createPdf({
    title: "Unofficial Transcript",
    subtitle: [
      student.local_id
        ? `${student.name} · Student number ${student.local_id}`
        : student.name,
      `${student.school ?? "Not enrolled"} · ${student.status}`,
      student.district_name,
    ],
    footer: `UNOFFICIAL${isSample ? " · SAMPLE DATA" : ""} · Confidential student information · Made ${today}`,
    watermark: "UNOFFICIAL",
  });
  const right = "right" as const;
  const center = "center" as const;

  const total = summarizeCredits(classes);
  pdf.heading("Summary");
  pdf.table(
    [
      { label: "GPA (unweighted)", width: 135 },
      { label: "GPA (weighted)", width: 135 },
      { label: "Credits earned", width: 135 },
      { label: "Credits attempted", width: 135 },
    ],
    [
      total
        ? [
            total.gpa,
            total.weightedGpa,
            total.credits.toFixed(1),
            total.attempted.toFixed(1),
          ]
        : ["–", "–", "0.0", "0.0"],
    ],
  );

  const years = Map.groupBy(
    classes,
    (item) => `${item.school_year} ${item.school_name}`,
  );
  for (const list of years.values()) {
    const [{ school_year, school_name, grade_level, is_current }] = list;
    const summary = summarizeCredits(list);
    pdf.heading(
      [
        school_year,
        grade_level && `Grade ${grade_level}`,
        school_name,
        is_current && "In progress",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    pdf.table(
      [
        { label: "Course", width: 190 },
        { label: "A–G", width: 40, align: center },
        { label: "Fall", width: 70, align: center },
        { label: "Spring", width: 70, align: center },
        { label: "Final", width: 90, align: center },
        { label: "Credits earned", width: 80, align: right },
      ],
      [
        ...list.map((item) => [
          item.course_name,
          item.ag_category ?? "–",
          showGrade(item.fall_grade),
          showGrade(item.spring_grade),
          item.final_grade === null
            ? is_current
              ? "In progress"
              : "No grade"
            : showGrade(item.final_grade),
          item.final_grade === null && is_current
            ? "–"
            : earned(item).toFixed(1),
        ]),
        ...(summary
          ? [
              [
                `Year GPA: ${summary.gpa} (weighted ${summary.weightedGpa})`,
                "",
                "",
                "",
                "",
                summary.credits.toFixed(1),
              ],
            ]
          : []),
      ],
      summary !== null,
    );
  }

  pdf.heading("Credits by subject");
  const subjects = Map.groupBy(classes, (item) => item.subject ?? "Other");
  const inProgress = (list: TranscriptClass[]) =>
    list
      .filter((item) => item.is_current && item.final_grade === null)
      .reduce((sum, item) => sum + Number(item.credits), 0);
  const sum = (list: TranscriptClass[]) =>
    list.reduce((credits, item) => credits + earned(item), 0);
  pdf.table(
    [
      { label: "Subject", width: 300 },
      { label: "Earned", width: 120, align: right },
      { label: "In progress", width: 120, align: right },
    ],
    [
      ...[...subjects]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([subject, list]) => [
          subject,
          sum(list).toFixed(1),
          inProgress(list).toFixed(1),
        ]),
      ["Total", sum(classes).toFixed(1), inProgress(classes).toFixed(1)],
    ],
    true,
  );

  pdf.heading("Notes");
  for (const note of [
    "This is an unofficial copy with no signature or seal. Ask the school office for an official transcript.",
    "Work completed at schools outside this district isn't included.",
    "A = 90 to 100%, B = 80 to 89%, C = 70 to 79%, D = 60 to 69%, F = below 60%. GPA uses final grades: A = 4, B = 3, C = 2, D = 1, F = 0. The weighted GPA adds 1 for an AP course passed with a C or better. Classes in progress don't count yet.",
    "A–G is the usual University of California subject category for the course. Check a school's approved list before relying on it.",
  ]) {
    pdf.paragraph(note);
  }
  return pdf.save();
}
