import {
  attendedInPerson,
  daysAbsent,
  daysForAda,
  gradeSpan,
  gradeSpans,
  isChronicallyAbsent,
  isTruant,
  loadSummaries,
  percent,
  type District,
  type School,
  type StudentSummary,
} from "../../../../lib/attendance";
import { isKind, kinds } from "../../../../lib/attendance-kinds";
import { query } from "../../../../lib/db";
import { createPdf } from "../../../../lib/pdf";
import {
  reportingRange,
  schoolMonths,
  type ReportingPeriod,
} from "../../../../lib/school-calendar";

export type Scope = {
  district: District;
  school?: School;
  schoolYear: string;
  days: string[];
  today: string;
};

const place = ({ district, school }: Scope) =>
  school
    ? `${school.school_name} · ${district.district_name}`
    : `${district.district_name} · All schools`;

/** No county has code 99, so the sample data uses it. */
const isSample = (district: District) =>
  Boolean(district.state_code?.startsWith("99"));

function footer({ district, today }: Scope) {
  const note = isSample(district)
    ? "SAMPLE DATA – NOT FOR SUBMISSION · "
    : "Confidential student information · ";
  return `${note}Printed ${today}`;
}

const lastDay = ({ days, today }: Scope) => {
  const end = days[days.length - 1];
  return end < today ? end : today;
};

function progress(scope: Scope) {
  const end = scope.days[scope.days.length - 1];
  return end < scope.today
    ? `School year ${scope.schoolYear} · ${scope.days.length} school days`
    : `School year ${scope.schoolYear} · DRAFT, year in progress · Through ${scope.today}`;
}

const sum = (rows: StudentSummary[], value: (row: StudentSummary) => number) =>
  rows.reduce((total, row) => total + value(row), 0);

function groupBy(rows: StudentSummary[], key: (row: StudentSummary) => string) {
  const groups = new Map<string, StudentSummary[]>();
  for (const row of rows) {
    const group = groups.get(key(row));
    if (group) group.push(row);
    else groups.set(key(row), [row]);
  }
  return groups;
}

/** Average daily attendance for P-1, P-2 or Annual, by state grade span. */
export async function adaReport(scope: Scope, period: ReportingPeriod) {
  const range = reportingRange(scope.days, period);
  if (!range) return null;
  const isDraft = range.to >= scope.today;
  const to = isDraft ? scope.today : range.to;
  const taught = scope.days.filter((day) => day <= to).length;
  if (taught === 0) return null;
  const rows = await loadSummaries({
    districtId: scope.district.district_id,
    schoolYear: scope.schoolYear,
    schoolId: scope.school?.school_id,
    to,
  });

  const ada = (group: StudentSummary[], value = daysForAda) =>
    (sum(group, value) / taught).toFixed(2);
  const pdf = await createPdf({
    title: `${period} Average Daily Attendance (ADA)`,
    subtitle: [
      place(scope),
      `School year ${scope.schoolYear} · ${range.from} to ${to} · ${taught} days taught`,
      ...(isDraft
        ? [`DRAFT: this reporting period runs through ${range.to}`]
        : []),
    ],
    footer: footer(scope),
  });
  pdf.heading("ADA by grade span");
  const spanRow = (label: string, group: StudentSummary[]) => [
    label,
    group.length.toLocaleString("en-US"),
    sum(group, daysForAda).toLocaleString("en-US"),
    ada(group),
    ada(group, (row) => row.study_credit),
  ];
  pdf.table(
    [
      { label: "Grade span", width: 130 },
      { label: "Students", width: 80, align: "right" },
      { label: "Days of attendance", width: 110, align: "right" },
      { label: "Regular ADA", width: 100, align: "right" },
      { label: "Of which ind. study", width: 110, align: "right" },
    ],
    [
      ...gradeSpans.map((span) =>
        spanRow(
          span,
          rows.filter((row) => gradeSpan(row.grade_level) === span),
        ),
      ),
      spanRow("Total", rows),
    ],
    true,
  );
  pdf.paragraph(
    "ADA is days of attendance divided by days taught in all full school months of the period (Education Code 41601). Excused and unexcused absences and out-of-school suspensions don't count as attendance. A student present for any part of the day counts for the full day.",
  );
  pdf.paragraph(
    "Enter the Regular ADA figures on line A-1 of the Attendance School District screen in the state's Principal Apportionment Data Collection (PADC). Independent study, transitional kindergarten, continuation, extended-year and nonpublic school ADA also have their own lines there.",
  );
  if (!scope.school) {
    pdf.heading("ADA by school");
    pdf.table(
      [
        { label: "School", width: 260 },
        { label: "Students", width: 80, align: "right" },
        { label: "Days of attendance", width: 100, align: "right" },
        { label: "ADA", width: 90, align: "right" },
      ],
      [...groupBy(rows, (row) => row.school_id).values()].map((group) => [
        group[0].school_name,
        group.length,
        sum(group, daysForAda).toLocaleString("en-US"),
        ada(group),
      ]),
    );
  }
  pdf.signature(
    "I certify that, to the best of my knowledge, this attendance is accurate and was recorded as California law requires.",
    "Signature of superintendent or designee",
  );
  return pdf.save();
}

/** Each student's yearly totals: the same figures as the CALPADS file. */
export async function absenceSummaryReport(scope: Scope) {
  const rows = await loadSummaries({
    districtId: scope.district.district_id,
    schoolYear: scope.schoolYear,
    schoolId: scope.school?.school_id,
    to: lastDay(scope),
  });
  const pdf = await createPdf({
    title: "Student Absence Summary",
    subtitle: [place(scope), progress(scope)],
    footer: footer(scope),
    landscape: true,
  });
  for (const group of groupBy(rows, (row) => row.school_id).values()) {
    if (!scope.school) pdf.heading(group[0].school_name);
    const right = "right" as const;
    pdf.table(
      [
        { label: "Student", width: 170 },
        { label: "State ID (SSID)", width: 80 },
        { label: "Grade", width: 36, align: "center" },
        { label: "Expected", width: 52, align: right },
        { label: "Attended", width: 52, align: right },
        { label: "Excused", width: 50, align: right },
        { label: "Unexcused", width: 56, align: right },
        { label: "Out susp.", width: 50, align: right },
        { label: "In susp.", width: 46, align: right },
        { label: "IS credit", width: 46, align: right },
        { label: "IS none", width: 42, align: right },
        { label: "Absent", width: 40, align: right },
      ],
      group.map((row) => [
        `${row.last_name}, ${row.first_name}`,
        row.student_id,
        row.grade_level,
        row.expected,
        attendedInPerson(row),
        row.excused,
        row.unexcused,
        row.out_suspension,
        row.in_suspension,
        row.study_credit,
        row.study_no_credit,
        percent(daysAbsent(row), row.expected),
      ]),
    );
  }
  pdf.signature(
    "I have reviewed these totals and they match the school's attendance records.",
    "Signature of principal or designee",
  );
  return pdf.save();
}

/** Chronic absenteeism and truancy, by school and grade. */
export async function absenteeismReport(scope: Scope) {
  const rows = await loadSummaries({
    districtId: scope.district.district_id,
    schoolYear: scope.schoolYear,
    schoolId: scope.school?.school_id,
    to: lastDay(scope),
  });
  const pdf = await createPdf({
    title: "Chronic Absenteeism and Truancy",
    subtitle: [place(scope), progress(scope)],
    footer: footer(scope),
  });
  const cells = (label: string, group: StudentSummary[]) => {
    const chronic = group.filter(isChronicallyAbsent).length;
    const truant = group.filter(isTruant).length;
    return [
      label,
      group.length.toLocaleString("en-US"),
      percent(sum(group, daysForAda), sum(group, (row) => row.expected)),
      chronic.toLocaleString("en-US"),
      percent(chronic, group.length),
      truant.toLocaleString("en-US"),
      percent(truant, group.length),
    ];
  };
  const columns = (label: string) => [
    { label, width: 200 },
    { label: "Students", width: 52, align: "right" as const },
    { label: "Attendance", width: 62, align: "right" as const },
    { label: "Chronic", width: 52, align: "right" as const },
    { label: "Chronic %", width: 58, align: "right" as const },
    { label: "Truant", width: 52, align: "right" as const },
    { label: "Truant %", width: 58, align: "right" as const },
  ];
  const byGrade = groupBy(rows, (row) => row.grade_level);
  const order = ["K", ...Array.from({ length: 12 }, (_, i) => String(i + 1))];
  pdf.heading("By grade");
  pdf.table(
    columns("Grade"),
    [
      ...order.flatMap((grade) => {
        const group = byGrade.get(grade);
        return group ? [cells(grade, group)] : [];
      }),
      cells("Total", rows),
    ],
    true,
  );
  if (!scope.school) {
    pdf.heading("By school");
    pdf.table(
      columns("School"),
      [...groupBy(rows, (row) => row.school_id).values()].map((group) =>
        cells(group[0].school_name, group),
      ),
    );
  }
  pdf.paragraph(
    "Chronic: absent 10% or more of the school days enrolled, for any reason (Education Code 60901). Truant: three or more unexcused full days or unexcused stretches of over 30 minutes in the year (Education Code 48260).",
  );
  return pdf.save();
}

/** A day-by-day register for one grade and school month, to sign and file. */
export async function registerReport(
  scope: Scope & { school: School },
  grade: string,
  monthNumber: number,
) {
  const month = schoolMonths(scope.days)[monthNumber - 1];
  if (!month) return null;
  const days = scope.days.filter((day) => day >= month.from && day <= month.to);
  const { rows } = await query<{
    name: string;
    student_id: string;
    entry_date: string;
    exit_date: string | null;
    marks: Record<string, string> | null;
  }>(
    `SELECT s.last_name || ', ' || s.first_name AS name, s.student_id,
       e.entry_date, e.exit_date,
       (SELECT jsonb_object_agg(a.day, a.kind) FROM public.absences a
        WHERE a.student_uuid = s.id AND a.day BETWEEN $4 AND $5
          AND a.day <= $6) AS marks
     FROM public.enrollments e JOIN public.students s ON s.id = e.student_uuid
     WHERE e.school_id = $1 AND e.school_year = $2 AND e.grade_level = $3
       AND e.entry_date <= $5 AND coalesce(e.exit_date, 'infinity') >= $4
     ORDER BY s.last_name, s.first_name, s.id`,
    [
      scope.school.school_id,
      scope.schoolYear,
      grade,
      month.from,
      month.to,
      scope.today,
    ],
  );
  const pdf = await createPdf({
    title: "Monthly Attendance Register",
    subtitle: [
      place(scope),
      `School year ${scope.schoolYear} · Grade ${grade} · ${month.label} · ${month.from} to ${month.to} · ${days.length} days taught`,
      ...(month.to >= scope.today ? ["DRAFT: this month isn't finished"] : []),
    ],
    footer: footer(scope),
    landscape: true,
  });
  let totalEnrolled = 0;
  let totalAttended = 0;
  const width = Math.min(26, 512 / days.length);
  const table = rows.map((row) => {
    let enrolled = 0;
    let attended = 0;
    const cells = days.map((day) => {
      if (day < row.entry_date || (row.exit_date && day > row.exit_date)) {
        return "–";
      }
      if (day > scope.today) return "";
      enrolled += 1;
      const kind = row.marks?.[day];
      if (!isKind(kind)) {
        attended += 1;
        return "·";
      }
      if (
        !["excused", "unexcused", "out_suspension", "study_no_credit"].includes(kind)
      ) {
        attended += 1;
      }
      return kinds[kind].code;
    });
    totalEnrolled += enrolled;
    totalAttended += attended;
    return [row.name, row.student_id, ...cells, enrolled, attended];
  });
  pdf.table(
    [
      { label: "Student", width: 104 },
      { label: "SSID", width: 56 },
      ...days.map((day) => ({
        label: `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`,
        width,
        align: "center" as const,
      })),
      { label: "Enr.", width: 24, align: "right" },
      { label: "Att.", width: 24, align: "right" },
    ],
    [
      ...table,
      ["Total", "", ...days.map(() => ""), totalEnrolled, totalAttended],
    ],
    true,
  );
  pdf.paragraph(
    `Key: · present, – not enrolled, ${Object.values(kinds)
      .map(({ label, code }) => `${code} ${label.replace(" – ", " ").toLowerCase()}`)
      .join(", ")}. Enr. is days enrolled. Att. is days attended, including P, T, I and A.`,
  );
  pdf.signature(
    "I certify that this register is a true record of attendance for the students and days shown.",
    "Signature of teacher or attendance clerk",
  );
  return pdf.save();
}

/** One student's attendance for every year, with each recorded absence. */
export async function studentReport(
  student: {
    id: string;
    name: string;
    student_id: string;
    district: District;
  },
  years: (StudentSummary & { school_year: string })[],
  today: string,
) {
  const { rows } = await query<{
    day: string;
    kind: string;
    reason: string | null;
    periods: number[] | null;
  }>(
    `SELECT a.day, a.kind, a.reason, a.periods FROM public.absences a
     JOIN public.students s ON s.id = a.student_uuid
     JOIN public.school_days d ON d.district_id = s.district_id
       AND d.day = a.day
     WHERE a.student_uuid = $1 AND a.day <= $2 ORDER BY a.day DESC`,
    [student.id, today],
  );
  const pdf = await createPdf({
    title: "Student Attendance Record",
    subtitle: [
      `${student.name} · State ID (SSID) ${student.student_id}`,
      student.district.district_name,
    ],
    footer: `${isSample(student.district) ? "SAMPLE DATA – NOT FOR SUBMISSION" : "Confidential student information"} · Printed ${today}`,
  });
  const right = "right" as const;
  pdf.heading("By school year");
  pdf.table(
    [
      { label: "Year", width: 60 },
      { label: "Grade", width: 36, align: "center" },
      { label: "School", width: 170 },
      { label: "Expected", width: 48, align: right },
      { label: "Attended", width: 48, align: right },
      { label: "Excused", width: 46, align: right },
      { label: "Unexc.", width: 40, align: right },
      { label: "Susp.", width: 36, align: right },
      { label: "Absent", width: 44, align: right },
    ],
    years.map((summary) => [
      summary.school_year,
      summary.grade_level,
      summary.school_name,
      summary.expected,
      attendedInPerson(summary),
      summary.excused,
      summary.unexcused,
      summary.out_suspension + summary.in_suspension,
      percent(daysAbsent(summary), summary.expected),
    ]),
  );
  pdf.heading("Absences and partial days");
  pdf.table(
    [
      { label: "Date", width: 70 },
      { label: "Type", width: 190 },
      { label: "Reason", width: 200 },
      { label: "Periods missed", width: 75 },
    ],
    rows.map((row) => [
      row.day,
      isKind(row.kind) ? kinds[row.kind].label : row.kind,
      row.reason ?? "",
      row.periods?.join(", ") ?? "",
    ]),
  );
  return pdf.save();
}

/**
 * The CALPADS Student Absence Summary (STAS) file, from CALPADS File
 * Specifications v18.0 (July 2026): fields 13.01 to 13.24, one line per
 * student and school, no header, each line ending in CR LF.
 */
export async function calpadsFile(scope: Scope, schools: School[]) {
  const { district, school, schoolYear } = scope;
  const codes = new Map(schools.map((item) => [item.school_id, item.state_code]));
  const rows = await loadSummaries({
    districtId: district.district_id,
    schoolYear,
    schoolId: school?.school_id,
    to: lastDay(scope),
  });
  const missing = new Set(
    rows.filter((row) => !codes.get(row.school_id)).map((row) => row.school_name),
  );
  if (!district.state_code || missing.size > 0) {
    return {
      error: `Add the state codes first. Missing: ${[
        ...(district.state_code ? [] : [district.district_name]),
        ...missing,
      ].join(", ")}.`,
    };
  }
  const plain = (value: string) => value.replace(/[",\r\n]/g, " ").trim();
  const lines = rows.map((row) =>
    [
      "STAS", // 13.01 Record type
      "", // 13.02 Transaction type: blank replaces the school's records
      "", // 13.03 Local record ID
      district.state_code, // 13.04 Reporting LEA
      codes.get(row.school_id), // 13.05 School of attendance
      schoolYear, // 13.06 Academic year
      plain(row.student_id), // 13.07 SSID
      plain(row.local_id || row.student_id).slice(0, 20), // 13.08 Local ID
      "", // 13.09 to 13.12 are no longer used
      "",
      "",
      "",
      "N", // 13.13 Exempt
      "N", // 13.14 Hourly attendance
      row.expected, // 13.15 Expected attendance days
      attendedInPerson(row), // 13.16 Days attended in person
      row.out_suspension, // 13.17 Out-of-school suspension
      row.in_suspension, // 13.18 In-school suspension
      row.excused, // 13.19 Excused
      row.unexcused, // 13.20 Unexcused
      row.study_no_credit, // 13.21 Independent study without ADA
      row.study_credit, // 13.22 Independent study with ADA
      "N", // 13.23 Period-by-period method
      "", // 13.24 Attendance recovery days
    ].join(","),
  );
  return { file: lines.map((line) => `${line}\r\n`).join("") };
}
