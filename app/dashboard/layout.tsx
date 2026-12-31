import Link from "next/link";
import { Suspense } from "react";
import { logout } from "../actions";
import { canSeeSchedules } from "../lib/access";
import { isFamily } from "../lib/permissions";
import { getUser } from "../lib/session";
import ApplyLook from "./apply-look";
import { canSeeReports } from "./reports/data";
import Tabs from "./tabs";
import TabsMenu from "./tabs-menu";

async function AllowedTabs() {
  const user = await getUser();
  // The other tabs are about whole schools. Families have everything on Home.
  const hasTabs = user && !isFamily(user.group);
  return (
    <Tabs
      permissions={hasTabs ? [...user.permissions] : []}
      seesSchedules={!!user && canSeeSchedules(user)}
      seesReports={!!user && canSeeReports(user)}
      isAdmin={user?.group === "admin"}
    />
  );
}

async function SavedLook() {
  const user = await getUser();
  return user && <ApplyLook look={user.look} tabs={user.tabs} />;
}

const buttonClass =
  "flex h-9 cursor-pointer items-center rounded-lg border border-zinc-300 px-3 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-700 dark:hover:bg-zinc-900 banner:border-white/50 banner:hover:bg-white/15 banner:focus-visible:outline-white";

/**
 * The header and tabs around every signed-in page. Layouts don't run again on
 * each navigation, so every page still checks the session itself.
 */
export default function DashboardLayout({
  children,
}: LayoutProps<"/dashboard">) {
  return (
    <>
      <header className="border-b border-zinc-200 bg-white px-4 font-sans dark:border-zinc-800 dark:bg-zinc-950 banner:border-blue-700 banner:bg-blue-700 banner:text-white dark:banner:border-blue-900 dark:banner:bg-blue-900">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between">
          <span className="text-lg font-semibold">Portal</span>
          <div className="flex gap-2">
            <TabsMenu className={buttonClass} />
            <Link href="/dashboard/settings" className={buttonClass}>
              Settings
            </Link>
            <form action={logout}>
              <button type="submit" className={buttonClass}>
                Sign out
              </button>
            </form>
          </div>
        </div>
        <Suspense fallback={<div className="tabs-space h-11" />}>
          <AllowedTabs />
        </Suspense>
        <Suspense>
          <SavedLook />
        </Suspense>
      </header>
      {children}
    </>
  );
}
