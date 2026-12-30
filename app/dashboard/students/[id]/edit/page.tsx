import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { canSeeStudent } from "../../../../lib/access";
import { query } from "../../../../lib/db";
import { can, requireUser } from "../../../../lib/session";
import { updateStudent } from "../../../actions";
import { NoAccess } from "../../../allowed";
import { studentEditFields } from "../../../forms";
import RecordForm from "../../../record-form";

export const metadata: Metadata = {
  title: "Edit student | Portal",
};

const options = Object.fromEntries(
  studentEditFields.flatMap((field) =>
    field.options
      ? [[field.name, field.options.map((value) => ({ value, label: value }))]]
      : [],
  ),
);

async function EditStudent({
  params,
}: Pick<PageProps<"/dashboard/students/[id]/edit">, "params">) {
  const user = await requireUser();
  if (!can(user, "edit_students")) return <NoAccess />;

  const { id } = await params;
  if (!(await canSeeStudent(user, id))) notFound();

  // updated_at is read as text because a JavaScript Date would round it.
  const result = await query<
    Record<string, string | null> & { version: string }
  >(
    `SELECT *, updated_at::text AS version
       FROM public.students WHERE id = $1`,
    [id],
  ).catch((error: Error) => {
    console.error("Loading a student to edit failed:", error.message);
    return null;
  });
  if (!result) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this record. Please try again later.
      </p>
    );
  }

  const student = result.rows[0];
  if (!student) notFound();

  return (
    <RecordForm
      key={student.version}
      action={updateStudent.bind(null, id, student.version)}
      fields={studentEditFields}
      options={options}
      initialValues={Object.fromEntries(
        studentEditFields.map(({ name }) => [name, student[name] ?? ""]),
      )}
      cancelHref={`/dashboard/students/${id}/profile`}
    />
  );
}

export default function EditStudentPage({
  params,
}: PageProps<"/dashboard/students/[id]/edit">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/dashboard/students"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← All students
        </Link>
        <h1 className="mb-6 text-2xl font-semibold tracking-tight">
          Edit student
        </h1>
        <Suspense fallback={<p>Loading…</p>}>
          <EditStudent params={params} />
        </Suspense>
      </div>
    </main>
  );
}
