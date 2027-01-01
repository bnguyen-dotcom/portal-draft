import { Suspense } from "react";
import { canSeeSchedules } from "../../lib/access";
import { getUser } from "../../lib/session";
import { canManageSchedule } from "./access";
import SectionNav from "./section-nav";

async function Sections() {
  const user = await getUser();
  return user && canSeeSchedules(user) ? (
    <SectionNav canPlan={canManageSchedule(user)} />
  ) : null;
}

export default function SchedulesLayout({
  children,
}: LayoutProps<"/dashboard/schedules">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Suspense fallback={<div className="mb-8 h-10" />}>
          <Sections />
        </Suspense>
        {children}
      </div>
    </main>
  );
}
