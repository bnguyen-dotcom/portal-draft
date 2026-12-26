import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { logout } from "../actions";
import { getUser } from "../lib/session";

export const metadata: Metadata = {
  title: "Dashboard | Portal",
};

async function DashboardContent() {
  const user = await getUser();
  if (!user) redirect("/");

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
      </main>
    </>
  );
}

export default function DashboardPage() {
  return (
    <div className="flex-1 bg-zinc-100 font-sans dark:bg-black">
      <Suspense fallback={<p className="p-8 text-center">Loading…</p>}>
        <DashboardContent />
      </Suspense>
    </div>
  );
}
