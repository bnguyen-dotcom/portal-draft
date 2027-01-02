import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { query } from "../../../lib/db";
import { can, type User } from "../../../lib/session";
import DataTable from "../../lists/data-table";
import type { Column } from "../../lists/table-state";
import { linkClass, mutedClass, primaryClass } from "../../grades/styles";
import Card from "./card";
import { loadEditable } from "./enrollments/data";
import { type Guardian, loadRemoved } from "./guardians/data";
import StudentDocuments from "./student-documents";

type Student = Record<
  "date_of_birth" | "district_name" | "student_id",
  string
> &
  Record<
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

async function loadRecord(id: string, user: User) {
  const [students, enrollments, guardians, editable, removed] =
    await Promise.all([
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
        [id, can(user, "guardians")],
      ),
      loadEditable(user, id),
      loadRemoved(user, id),
    ]);
  return {
    student: students.rows[0],
    enrollments: enrollments.rows,
    guardians: guardians.rows,
    editable,
    removed,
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
 * Who a student is: their details, guardians, documents and enrollments. Shows
 * the parts this person may see. Check that they may see the student at all
 * before rendering it.
 */
export default async function StudentProfile({
  id,
  user,
}: {
  id: string;
  user: User;
}) {
  const record = await loadRecord(id, user).catch((error: Error) => {
    console.error("Loading a student record failed:", error.message);
    return null;
  });
  if (!record) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this record. Please try again later.
      </p>
    );
  }

  const { student, enrollments, guardians, editable, removed } = record;
  if (!student) notFound();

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

      {can(user, "guardians") && (
        <Card title="Guardians">
          {guardians.length === 0 && <p>No guardians yet.</p>}
          <div className="flex flex-col gap-8">
            {guardians.map((guardian) => (
              <div key={guardian.guardian_id}>
                <div className="mb-3 flex items-baseline justify-between gap-4">
                  <h3 className="min-w-0 font-semibold break-words">
                    {guardian.first_name} {guardian.last_name}
                    {guardian.is_primary && " (primary)"}
                  </h3>
                  {can(user, "edit_students") && (
                    <Link
                      href={`/dashboard/students/${id}/guardians/${encodeURIComponent(guardian.guardian_id)}`}
                      className={`shrink-0 text-sm ${linkClass}`}
                    >
                      Edit
                      <span className="sr-only">
                        {" "}
                        {guardian.first_name} {guardian.last_name}
                      </span>
                    </Link>
                  )}
                </div>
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
          {removed.length > 0 && (
            <details className={`mt-6 ${mutedClass}`}>
              <summary className="cursor-pointer">
                Removed guardians ({removed.length})
              </summary>
              <ul className="mt-2 space-y-1">
                {removed.map((guardian) => (
                  <li key={guardian.change_id}>
                    {guardian.name}
                    {guardian.relationship && ` (${guardian.relationship})`},
                    removed by {guardian.changed_by} on {guardian.changed_at}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {can(user, "edit_students") && (
            <Link
              href={`/dashboard/add/guardians?student=${student.student_id}`}
              className={`mt-6 inline-flex items-center ${primaryClass}`}
            >
              Add guardian
            </Link>
          )}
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
          <DataTable
            inCard
            columns={
              [
                { key: "year", label: "Year" },
                { key: "grade", label: "Grade", type: "grade" },
                { key: "school", label: "School", pick: true },
                { key: "entered", label: "Entered", type: "date" },
                { key: "left", label: "Left", type: "date" },
                { key: "reason", label: "Reason", pick: true },
                ...(editable.size > 0
                  ? [{ key: "edit", label: "Change", plain: true }]
                  : []),
              ].map((column) => ({
                ...column,
                className: "whitespace-nowrap",
              })) as Column[]
            }
            rows={enrollments.map((enrollment) => {
              const values = [
                enrollment.school_year,
                enrollment.grade_level,
                enrollment.school_name,
                enrollment.entry_date,
                enrollment.exit_date,
                enrollment.exit_reason,
              ];
              const { enrollment_id } = enrollment;
              return {
                id: enrollment_id,
                values: editable.size > 0 ? [...values, null] : values,
                cells: [
                  ...values,
                  editable.has(enrollment_id) && (
                    <Link
                      key="edit"
                      href={`/dashboard/students/${id}/enrollments/${encodeURIComponent(enrollment_id)}`}
                      className={linkClass}
                    >
                      {enrollment.exit_date ? "Edit" : "End or edit"}
                      <span className="sr-only">
                        {" "}
                        {enrollment.school_year} at {enrollment.school_name}
                      </span>
                    </Link>
                  ),
                ].slice(0, editable.size > 0 ? undefined : values.length),
              };
            })}
          />
        )}
        {can(user, "edit_students") &&
          enrollments.every(({ exit_date }) => exit_date !== null) && (
            <Link
              href={`/dashboard/add/enrollments?student=${student.student_id}`}
              className={`mt-4 inline-flex items-center ${primaryClass}`}
            >
              Add enrollment
            </Link>
          )}
      </Card>
    </>
  );
}
