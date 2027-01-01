import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can, requireUser } from "../../../../../lib/session";
import { isUuid } from "../../../../../lib/uuid";
import { NoAccess } from "../../../../allowed";
import { mutedClass } from "../../../../grades/styles";
import RecordForm from "../../../../record-form";
import { updateEnrollment } from "../actions";
import { findEnrollment, loadChanges, type Values } from "../data";
import RemoveButton from "../remove-button";
import { enrollmentFields } from "../rules";

export const metadata: Metadata = {
  title: "Edit enrollment | Portal",
};

const labels: [string, string][] = [
  ["entry_date", "First day"],
  ["grade_level", "Grade level"],
  ["exit_date", "Last day"],
  ["exit_reason", "Why they left"],
];

/** Such as "Last day: none to 2026-12-18". */
const describe = (before: Values, after: Values) =>
  labels
    .filter(([name]) => before[name] !== after[name])
    .map(
      ([name, label]) =>
        `${label}: ${before[name] ?? "none"} to ${after[name] ?? "none"}`,
    )
    .join(". ");

async function EditEnrollment({
  params,
}: Pick<
  PageProps<"/dashboard/students/[id]/enrollments/[enrollmentId]">,
  "params"
>) {
  const user = await requireUser();
  if (!can(user, "edit_students")) return <NoAccess />;
  const { id, enrollmentId } = await params;
  if (!isUuid(id)) notFound();
  const data = await Promise.all([
    findEnrollment(user, id, decodeURIComponent(enrollmentId)),
    loadChanges(decodeURIComponent(enrollmentId)),
  ]).catch((error: Error) => {
    console.error("Loading an enrollment failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this enrollment. Please try again later.
      </p>
    );
  }
  const [enrollment, changes] = data;
  if (!enrollment) notFound();

  const fields = enrollmentFields(enrollment);
  const profile = `/dashboard/students/${id}/profile`;
  return (
    <>
      <Link
        href={profile}
        className="mb-6 inline-block text-sm font-medium hover:underline"
      >
        ← {enrollment.student}
      </Link>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">
        Edit enrollment
      </h1>
      <p className="mb-6">
        {enrollment.school_name}, {enrollment.school_year}
      </p>
      <RecordForm
        key={enrollment.version}
        action={updateEnrollment.bind(
          null,
          id,
          enrollment.enrollment_id,
          enrollment.version,
        )}
        fields={fields}
        options={Object.fromEntries(
          fields.flatMap(({ name, options }) =>
            options
              ? [[name, options.map((value) => ({ value, label: value }))]]
              : [],
          ),
        )}
        initialValues={{
          entry_date: enrollment.entry_date,
          grade_level: enrollment.grade_level,
          exit_date: enrollment.exit_date ?? "",
          exit_reason: enrollment.exit_reason ?? "",
        }}
        cancelHref={profile}
      />

      <section className={`mt-8 ${mutedClass}`}>
        <h2 className="mb-2 font-semibold">When you enter a last day</h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>Attendance stops counting after that day.</li>
          <li>
            Their classes at this school end. Grades and attendance so far stay.
          </li>
          <li>
            Their status changes to match why they left. It stays Active if
            they&apos;re moving to another school in this district, and that
            school can then enroll them from the next day.
          </li>
          <li>To undo it, clear the last day and why they left.</li>
        </ul>
      </section>

      <section className="mt-8">
        <h2 className="mb-2 font-semibold">Added by mistake?</h2>
        <p className={`mb-3 ${mutedClass}`}>
          You can remove an enrollment that has no classes or absences yet.
        </p>
        <RemoveButton studentId={id} enrollmentId={enrollment.enrollment_id} />
      </section>

      {changes.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Changes</h2>
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {changes.map((change) => (
              <li key={change.change_id} className="py-2">
                {describe(change.old_values, change.new_values)}
                <span className={`block ${mutedClass}`}>
                  {change.changed_by} on {change.changed_at}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function EditEnrollmentPage({
  params,
}: PageProps<"/dashboard/students/[id]/enrollments/[enrollmentId]">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<p>Loading…</p>}>
          <EditEnrollment params={params} />
        </Suspense>
      </div>
    </main>
  );
}
