import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { query } from "../../../lib/db";
import { getPhotoUrls } from "../../../lib/photos";
import { isFamily } from "../../../lib/permissions";
import { can, type User } from "../../../lib/session";
import StudentPhoto from "../../student-photo";
import Card from "./card";
import PhotoControls from "./photo-controls";
import StudentAssignments from "./student-assignments";
import StudentAttendance from "./student-attendance";
import StudentChanges from "./student-changes";
import StudentClasses from "./student-classes";
import StudentDashboard from "./student-dashboard";
import StudentDocuments from "./student-documents";

type Student = Record<
  | "first_name"
  | "last_name"
  | "student_id"
  | "date_of_birth"
  | "status"
  | "district_name",
  string
> &
  Record<
    | "middle_name"
    | "preferred_name"
    | "local_id"
    | "gender"
    | "home_language"
    | "address_line1"
    | "address_line2"
    | "city"
    | "state"
    | "zip_code",
    string | null
  >;

type Enrollment = {
  enrollment_id: string;
  school_name: string;
  school_year: string;
  grade_level: string;
  entry_date: string;
  exit_date: string | null;
  exit_reason: string | null;
};

type Guardian = {
  guardian_id: string;
  first_name: string;
  last_name: string;
  relationship: string | null;
  phone: string | null;
  email: string | null;
  preferred_language: string | null;
  is_primary: boolean;
  can_pick_up: boolean;
  can_view_records: boolean;
};

async function loadRecord(id: string, showGuardians: boolean) {
  const [students, enrollments, guardians] = await Promise.all([
    query<Student>(
      `SELECT s.*, d.district_name
       FROM public.students s JOIN public.districts d USING (district_id)
       WHERE s.id = $1`,
      [id],
    ),
    query<Enrollment>(
      `SELECT e.*, sc.school_name
       FROM public.enrollments e JOIN public.schools sc USING (school_id)
       WHERE e.student_uuid = $1 ORDER BY e.entry_date DESC`,
      [id],
    ),
    query<Guardian>(
      `SELECT * FROM public.guardians WHERE student_uuid = $1 AND $2
       ORDER BY is_primary DESC, last_name, first_name`,
      [id, showGuardians],
    ),
  ]);
  return {
    student: students.rows[0],
    enrollments: enrollments.rows,
    guardians: guardians.rows,
  };
}

function Details({ items }: { items: [string, string | null][] }) {
  return (
    <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-3">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-zinc-600 dark:text-zinc-400">{label}</dt>
          <dd className="font-medium break-words">{value || "—"}</dd>
        </div>
      ))}
    </dl>
  );
}

const yesNo = (value: boolean) => (value ? "Yes" : "No");

/**
 * Shows the parts of a student's record that this person may see. Check that
 * they may see the student at all before rendering it.
 */
export default async function StudentRecord({
  id,
  user,
}: {
  id: string;
  user: User;
}) {
  const record = await loadRecord(id, can(user, "guardians")).catch(
    (error: Error) => {
      console.error("Loading a student record failed:", error.message);
      return null;
    },
  );
  if (!record) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this record. Please try again later.
      </p>
    );
  }

  const { student, enrollments, guardians } = record;
  if (!student) notFound();
  const photoUrl = (await getPhotoUrls([id])).get(id);

  const cityLine = [
    student.city,
    [student.state, student.zip_code].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");
  const address = [student.address_line1, student.address_line2, cityLine]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      {can(user, "edit_students") && (
        <Link
          href={`/dashboard/students/${id}/edit`}
          className="float-right ml-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
        >
          Edit
        </Link>
      )}
      <div className="flex flex-wrap items-center gap-5">
        <StudentPhoto
          url={photoUrl}
          firstName={student.first_name}
          lastName={student.last_name}
          size="large"
        />
        <div className="min-w-0">
          <h1 className="text-3xl font-semibold tracking-tight break-words">
            {[student.first_name, student.middle_name, student.last_name]
              .filter(Boolean)
              .join(" ")}
          </h1>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            Student ID {student.student_id} · {student.status}
          </p>
          {can(user, "edit_students") && (
            <PhotoControls studentId={id} hasPhoto={photoUrl !== undefined} />
          )}
        </div>
      </div>

      {isFamily(user.group) && can(user, "grades") && (
        <>
          <Suspense
            fallback={
              <Card title="To do">
                <p>Loading…</p>
              </Card>
            }
          >
            <StudentDashboard studentId={id} />
          </Suspense>
          <Suspense
            fallback={
              <Card title="Recent changes">
                <p>Loading…</p>
              </Card>
            }
          >
            <StudentChanges studentId={id} />
          </Suspense>
        </>
      )}

      <Card title="Student">
        <Details
          items={[
            ["Preferred name", student.preferred_name],
            ["Local ID", student.local_id],
            ["District", student.district_name],
            ...(can(user, "personal")
              ? ([
                  ["Date of birth", student.date_of_birth],
                  ["Gender", student.gender],
                  ["Home language", student.home_language],
                  ["Address", address],
                ] as [string, string | null][])
              : []),
          ]}
        />
      </Card>

      {can(user, "grades") && (
        <Suspense
          fallback={
            <Card title="Classes and grades">
              <p>Loading classes…</p>
            </Card>
          }
        >
          <StudentClasses studentId={id} user={user} />
          <StudentAssignments studentId={id} />
        </Suspense>
      )}

      {can(user, "attendance") && (
        <Card title="Attendance">
          <Suspense fallback={<p>Loading attendance…</p>}>
            <StudentAttendance studentId={id} />
          </Suspense>
        </Card>
      )}

      {can(user, "documents") && (
        <Card title="Documents">
          <Suspense fallback={<p>Loading documents…</p>}>
            <StudentDocuments
              studentId={id}
              canEdit={can(user, "edit_documents")}
            />
          </Suspense>
        </Card>
      )}

      <Card title="Enrollments">
        {enrollments.length === 0 && <p>No enrollments yet.</p>}
        {enrollments.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-zinc-200 dark:border-zinc-800">
                <tr>
                  {["Year", "Grade", "School", "Entered", "Left", "Reason"].map(
                    (heading) => (
                      <th
                        key={heading}
                        scope="col"
                        className="py-2 pr-4 font-semibold"
                      >
                        {heading}
                      </th>
                    ),
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
                {enrollments.map((enrollment) => (
                  <tr key={enrollment.enrollment_id}>
                    {[
                      enrollment.school_year,
                      enrollment.grade_level,
                      enrollment.school_name,
                      enrollment.entry_date,
                      enrollment.exit_date,
                      enrollment.exit_reason,
                    ].map((value, index) => (
                      <td key={index} className="py-2 pr-4 whitespace-nowrap">
                        {value ?? "—"}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {can(user, "guardians") && (
        <Card title="Guardians">
          {guardians.length === 0 && <p>No guardians yet.</p>}
          <div className="flex flex-col gap-8">
            {guardians.map((guardian) => (
              <div key={guardian.guardian_id}>
                <h3 className="mb-3 font-semibold">
                  {guardian.first_name} {guardian.last_name}
                  {guardian.is_primary && " (primary)"}
                </h3>
                <Details
                  items={[
                    ["Relationship", guardian.relationship],
                    ["Phone", guardian.phone],
                    ["Email", guardian.email],
                    ["Preferred language", guardian.preferred_language],
                    ["Can pick up", yesNo(guardian.can_pick_up)],
                    ["Can view records", yesNo(guardian.can_view_records)],
                  ]}
                />
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
