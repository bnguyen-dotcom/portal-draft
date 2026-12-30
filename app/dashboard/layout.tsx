import { Suspense } from "react";
import { logout } from "../actions";
import { canSeeSchedules } from "../lib/access";
import { isFamily } from "../lib/permissions";
import { getUser } from "../lib/session";
import Tabs from "./tabs";

async function AllowedTabs() {
  const user = await getUser();
  // The other tabs are about whole schools. Families have everything on Home.
  const hasTabs = user && !isFamily(user.group);
  return (
    <Tabs
      permissions={hasTabs ? [...user.permissions] : []}
      seesSchedules={!!user && canSeeSchedules(user)}
      isAdmin={user?.group === "admin"}
    />
  );
}

/**
 * The header and tabs around every signed-in page. Layouts don't run again on
 * each navigation, so every page still checks the session itself.
 */
export default function DashboardLayout({
  children,
}: LayoutProps<"/dashboard">) {
  return (
    <>
      <header className="border-b border-zinc-200 bg-white px-4 font-sans dark:border-zinc-800 dark:bg-zinc-950">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between">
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
        <Suspense fallback={<div className="h-11" />}>
          <AllowedTabs />
        </Suspense>
      </header>
      {children}
    </>
  );
}
