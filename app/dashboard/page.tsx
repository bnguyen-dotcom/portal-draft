import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "../actions";
import { getUser } from "../lib/session";
import DatabaseView from "./database-view";
import { forms } from "./forms";
import { readFilters } from "./student-filters";
import StudentList from "./student-list";

export const metadata: Metadata = {
  title: "Dashboard | Portal",
};

async function DashboardContent({
  searchParams,
}: Pick<PageProps<"/dashboard">, "searchParams">) {
  const user = await getUser();
  if (!user) redirect("/");

  const urlParams = await searchParams;
  const { table, q, page } = urlParams;
  const search = typeof q === "string" ? q.trim().slice(0, 100) : "";
  const pageNumber = /^[1-9]\d{0,5}$/.test(String(page)) ? Number(page) : 1;

  return (
    <>
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4">
          <span className="font-semibold">Portal</span>
          <form action={logout}>
            <button
              type="submit"
              className="h-9 cursor-pointer rounded-lg border border-zinc-300 px-3 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              Sign out
            </button>
          </form>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl px-4 py-12">
        <h1 className="text-3xl font-semibold tracking-tight break-words">
          Welcome, {user.username}
        </h1>
        <p className="mt-2 text-zinc-600 dark:text-zinc-400">
          You&apos;re signed in to Portal.
        </p>
        <nav aria-label="Add records" className="mt-6 flex flex-wrap gap-2">
          {Object.entries(forms).map(([name, form]) => (
            <Link
              key={name}
              href={`/dashboard/add/${name}`}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {form.title}
            </Link>
          ))}
        </nav>
        <section className="mt-10">
          <h2 className="mb-4 text-xl font-semibold">Student records</h2>
          <Suspense fallback={<p>Loading students…</p>}>
            <StudentList
              search={search}
              filters={readFilters(urlParams)}
              page={pageNumber}
            />
          </Suspense>
        </section>
        <section className="mt-12">
          <h2 className="mb-4 text-xl font-semibold">All tables</h2>
          <Suspense fallback={<p>Loading data…</p>}>
            <DatabaseView table={typeof table === "string" ? table : undefined} />
          </Suspense>
        </section>
      </main>
    </>
  );
}

export default function DashboardPage({
  searchParams,
}: PageProps<"/dashboard">) {
  return (
    <div className="flex-1 bg-zinc-100 font-sans dark:bg-black">
      <Suspense fallback={<p className="p-8 text-center">Loading…</p>}>
        <DashboardContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
