import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { isFamily } from "../lib/permissions";
import { requireUser } from "../lib/session";
import { setupMessage } from "./allowed";
import { canReview } from "./attendance/absences/data";
import WaitingNotice from "./attendance/absences/waiting-notice";
import { canSeeMissing } from "./attendance/missing/data";
import MissingNotice from "./attendance/missing/missing-notice";
import CalendarCard from "./calendar/calendar-card";
import WithClock from "./clock/clock-card";
import FamilyHome from "./family-home";
import { canAdd, forms } from "./forms";
import HomeSummary from "./home-summary";

export const metadata: Metadata = {
  title: "Home | Portal",
};

async function HomeContent() {
  const user = await requireUser();
  const message = setupMessage(user);
  if (!message && isFamily(user.group)) return <FamilyHome user={user} />;
  const addable = Object.entries(forms).filter(([name]) => canAdd(user, name));

  const heading = (
    <h1 className="text-3xl font-semibold tracking-tight break-words">
      Welcome, {user.username}
    </h1>
  );
  if (message) {
    return (
      <>
        {heading}
        <p className="mt-8">{message}</p>
      </>
    );
  }

  return (
    <>
      {heading}
      {canReview(user) && (
        <Suspense>
          <WaitingNotice user={user} />
        </Suspense>
      )}
      {canSeeMissing(user) && (
        <Suspense>
          <MissingNotice user={user} />
        </Suspense>
      )}
      <WithClock user={user}>
        <CalendarCard user={user} />
        <Suspense fallback={<p className="mt-8">Loading totals…</p>}>
          <HomeSummary user={user} />
        </Suspense>
      </WithClock>
      {addable.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-4 text-xl font-semibold">Add records</h2>
          <nav aria-label="Add records" className="flex flex-wrap gap-2">
            {addable.map(([name, form]) => (
              <Link
                key={name}
                href={`/dashboard/add/${name}`}
                className="rounded-lg border border-zinc-300 bg-white px-4 py-2 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:bg-zinc-950 dark:hover:bg-zinc-900"
              >
                {form.title}
              </Link>
            ))}
          </nav>
          {user.group === "admin" && (
            <p className="mt-6 text-sm">
              <Link
                href="/dashboard/tables"
                className="font-medium text-blue-600 hover:underline dark:text-blue-400"
              >
                View all database tables
              </Link>
            </p>
          )}
        </section>
      )}
    </>
  );
}

export default function HomePage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Suspense fallback={<p>Loading…</p>}>
          <HomeContent />
        </Suspense>
      </div>
    </main>
  );
}
