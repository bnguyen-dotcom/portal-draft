import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import type { User } from "../../../lib/session";
import { boxClass, mutedClass } from "../../grades/styles";
import DataTable from "../../lists/data-table";
import Card from "../../students/[id]/card";
import { enrolledNow } from "../data";
import { formatRoom } from "../parts";
import { type Planned, planStep } from "./move-up";
import { gradesBySchool, loadDistrictSchools, NEXT_YEAR } from "./plan";

// What teachers and families see of next year, once it's published.

type NextClass = {
  id: string;
  school_id: string;
  course_name: string | null;
  period: number | null;
  room: string | null;
  teacher: string | null;
};

const logFailure = (error: Error) => {
  console.error("Loading next year failed:", error.message);
  return null;
};

async function loadStudent(studentId: string) {
  const { rows } = await query<
    Planned & { district_id: string; school_year: string }
  >(
    `SELECT s.district_id, y.school_year, e.school_id, e.grade_level AS grade,
       p.choice, p.school_id AS to_school
     FROM public.students s
     JOIN public.year_plans y ON y.district_id = s.district_id
       AND y.school_year = ${NEXT_YEAR} AND y.published_at IS NOT NULL
     JOIN ${enrolledNow("school_id", "$2::date")} e ON e.student_uuid = s.id
     LEFT JOIN public.planned_students p
       ON p.student_uuid = s.id AND p.school_year = y.school_year
     WHERE s.id = $1`,
    [studentId, today()],
  );
  if (rows.length === 0) return null;
  const [student] = rows;
  const [schools, { rows: classes }] = await Promise.all([
    loadDistrictSchools(student.district_id),
    query<NextClass>(
      `SELECT c.planned_id::text AS id, c.school_id, c.course_name, c.period,
         c.room, t.first_name || ' ' || t.last_name AS teacher
       FROM public.planned_places p
       JOIN public.planned_classes c USING (planned_id)
       LEFT JOIN public.teachers t ON t.teacher_id = c.teacher_id
         AND t.is_active
       WHERE p.student_uuid = $1 AND p.school_year = $2
       ORDER BY c.period`,
      [studentId, student.school_year],
    ),
  ]);
  const next = planStep(student, gradesBySchool(schools));
  const school = schools.find(({ school_id }) => school_id === next.school_id);
  if (!school || !next.grade) return null;
  return {
    year: student.school_year,
    grade: next.grade,
    school: school.school_name,
    classes: classes.filter((item) => item.school_id === next.school_id),
  };
}

const NO_TEACHER = "To be announced";

/** A student's classes next year. Check access to the student first. */
export async function StudentNextYear({ studentId }: { studentId: string }) {
  const next = await loadStudent(studentId).catch(logFailure);
  if (!next || next.classes.length === 0) return null;
  const [first] = next.classes;
  return (
    <Card title={`Next year (${next.year})`}>
      <p className={`mb-4 ${mutedClass}`}>
        {next.grade === "K" ? "Kindergarten" : `Grade ${next.grade}`} ·{" "}
        {next.school}. Classes can still change before school starts.
      </p>
      {first.period === null ? (
        <p>
          Teacher:{" "}
          <span className="font-medium">{first.teacher ?? NO_TEACHER}</span>
          {first.room && ` · ${formatRoom(first.room)}`} · All day
        </p>
      ) : (
        <DataTable
          inCard
          columns={[
            { key: "period", label: "Period", type: "number" },
            { key: "class", label: "Class" },
            { key: "teacher", label: "Teacher" },
            { key: "room", label: "Room" },
          ]}
          rows={next.classes.map((item) => ({
            id: item.id,
            values: [
              item.period,
              item.course_name,
              item.teacher ?? NO_TEACHER,
              item.room,
            ],
          }))}
        />
      )}
    </Card>
  );
}

/** A teacher's own classes next year. */
export async function TeacherNextYear({ user }: { user: User }) {
  if (user.scope.type !== "classes") return null;
  const result = await query<
    Omit<NextClass, "teacher" | "school_id"> & {
      school_year: string;
      grades: string[];
      students: number;
    }
  >(
    `SELECT c.planned_id::text AS id, c.school_year, c.course_name, c.period,
       c.room, c.grades,
       (SELECT count(*)::int FROM public.planned_places p
         WHERE p.planned_id = c.planned_id) AS students
     FROM public.planned_classes c
     JOIN public.year_plans y USING (district_id, school_year)
     WHERE c.school_year = ${NEXT_YEAR} AND y.published_at IS NOT NULL
       AND c.teacher_id = ANY ($1::uuid[])
     ORDER BY c.period, c.planned_id`,
    [user.scope.teacherIds],
  ).catch(logFailure);
  if (!result || result.rows.length === 0) return null;
  return (
    <section className={`mt-8 p-5 ${boxClass}`}>
      <h2 className="mb-1 text-lg font-semibold">
        Next year ({result.rows[0].school_year})
      </h2>
      <p className={`mb-4 ${mutedClass}`}>
        Classes and students can still change before school starts.
      </p>
      <DataTable
        inCard
        columns={[
          { key: "period", label: "Period", type: "number" },
          { key: "class", label: "Class" },
          { key: "room", label: "Room" },
          { key: "students", label: "Students", type: "number" },
        ]}
        rows={result.rows.map((item) => ({
          id: item.id,
          values: [
            item.period,
            item.course_name ?? `Grade ${item.grades.join(", ")}, all day`,
            item.room,
            item.students,
          ],
        }))}
      />
    </section>
  );
}
