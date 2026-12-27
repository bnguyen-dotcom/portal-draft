import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { query } from "../../../lib/db";
import { getPhotoUrls } from "../../../lib/photos";
import { isUuid } from "../../../lib/uuid";
import StudentPhoto from "../../student-photo";
import PhotoControls from "./photo-controls";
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

async function loadRecord(id: string) {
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
      `SELECT * FROM public.guardians WHERE student_uuid = $1
       ORDER BY is_primary DESC, last_name, first_name`,
      [id],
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

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-6 rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-950">
      <h2 className="mb-4 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

const yesNo = (value: boolean) => (value ? "Yes" : "No");

/** Shows one student's full record. Check the session before rendering it. */
export default async function StudentRecord({ id }: { id: string }) {
  if (!isUuid(id)) notFound();

  const record = await loadRecord(id).catch((error: Error) => {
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
      <Link
        href={`/dashboard/students/${id}/edit`}
        className="float-right ml-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
      >
        Edit
      </Link>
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
          <PhotoControls studentId={id} hasPhoto={photoUrl !== undefined} />
        </div>
      </div>

      <Card title="Student">
        <Details
          items={[
            ["Preferred name", student.preferred_name],
            ["Date of birth", student.date_of_birth],
            ["Gender", student.gender],
            ["Home language", student.home_language],
            ["Local ID", student.local_id],
            ["District", student.district_name],
            ["Address", address],
          ]}
        />
      </Card>

      <Card title="Documents">
        <Suspense fallback={<p>Loading documents…</p>}>
          <StudentDocuments studentId={id} />
        </Suspense>
      </Card>

      <Card title="Enrollments">
        {enrollments.length === 0 && <p>No enrollments yet.</p>}
        <div className="flex flex-col gap-6">
          {enrollments.map((enrollment) => (
            <Details
              key={enrollment.enrollment_id}
              items={[
                ["School", enrollment.school_name],
                ["School year", enrollment.school_year],
                ["Grade", enrollment.grade_level],
                ["Entry date", enrollment.entry_date],
                ["Exit date", enrollment.exit_date],
                ["Exit reason", enrollment.exit_reason],
              ]}
            />
          ))}
        </div>
      </Card>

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
    </>
  );
}
