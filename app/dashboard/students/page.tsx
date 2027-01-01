import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { isFamily } from "../../lib/permissions";
import { can, requireUser } from "../../lib/session";
import Allowed, { NoAccess } from "../allowed";
import { readSize } from "../lists/read-size";
import { readPage, readState } from "../lists/table-state";
import { columnsFor } from "../student-filters";
import StudentList from "../student-list";

export const metadata: Metadata = {
  title: "Students | Portal",
};

async function Students({
  searchParams,
}: Pick<PageProps<"/dashboard/students">, "searchParams">) {
  const user = await requireUser();
  if (isFamily(user.group)) redirect("/dashboard");
  if (!can(user, "students")) return <NoAccess />;

  const urlParams = await searchParams;
  return (
    <StudentList
      user={user}
      state={readState(urlParams, columnsFor(user))}
      page={readPage(urlParams.page)}
      size={await readSize("students", urlParams.rows)}
    />
  );
}

export default function StudentsPage({
  searchParams,
}: PageProps<"/dashboard/students">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Students</h1>
          <Allowed permission="edit_students">
            <Link
              href="/dashboard/add/students"
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              Add student
            </Link>
          </Allowed>
        </div>
        <Suspense fallback={<p>Loading students…</p>}>
          <Students searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
