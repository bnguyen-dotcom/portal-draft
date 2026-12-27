import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "../../lib/session";
import { readFilters } from "../student-filters";
import StudentList from "../student-list";

export const metadata: Metadata = {
  title: "Students | Portal",
};

async function Students({
  searchParams,
}: Pick<PageProps<"/dashboard/students">, "searchParams">) {
  await requireUser();

  const urlParams = await searchParams;
  const { q, page } = urlParams;
  return (
    <StudentList
      search={typeof q === "string" ? q.trim().slice(0, 100) : ""}
      filters={readFilters(urlParams)}
      page={/^[1-9]\d{0,5}$/.test(String(page)) ? Number(page) : 1}
    />
  );
}

export default function StudentsPage({
  searchParams,
}: PageProps<"/dashboard/students">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-5xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-3xl font-semibold tracking-tight">Students</h1>
          <Link
            href="/dashboard/add/students"
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Add student
          </Link>
        </div>
        <Suspense fallback={<p>Loading students…</p>}>
          <Students searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
