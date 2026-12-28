import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { canSeeStudent, logAccess } from "../../../lib/access";
import { can, requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import StudentRecord from "./student-record";

export const metadata: Metadata = {
  title: "Student record | Portal",
};

async function ProtectedRecord({
  params,
}: Pick<PageProps<"/dashboard/students/[id]">, "params">) {
  const user = await requireUser();
  if (!can(user, "students")) return <NoAccess />;

  const { id } = await params;
  if (!(await canSeeStudent(user, id))) notFound();
  await logAccess(user, "Viewed student", { studentId: id });
  return <StudentRecord id={id} user={user} />;
}

export default function StudentPage({
  params,
}: PageProps<"/dashboard/students/[id]">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-5xl">
        <Link
          href="/dashboard/students"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← All students
        </Link>
        <Suspense fallback={<p>Loading…</p>}>
          <ProtectedRecord params={params} />
        </Suspense>
      </div>
    </main>
  );
}
