import { Suspense } from "react";
import { canSeeSchedules } from "../lib/access";
import { groups, isFamily } from "../lib/permissions";
import { can, getUser } from "../lib/session";
import ApplyLook from "./apply-look";
import { loadProfile } from "./profile/data";
import MailAlert from "./messages/mail-alert";
import ProfileMenu from "./profile/profile-menu";
import { canSeeReports } from "./reports/data";
import Tabs from "./tabs";
import TabsMenu from "./tabs-menu";

async function AllowedTabs() {
  const user = await getUser();
  // The other tabs are about whole schools. Families have everything else on Home.
  const isStaff = user && !isFamily(user.group);
  return (
    <Tabs
      permissions={isStaff ? [...user.permissions] : []}
      hasMessages={!!user && can(user, "messages")}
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

async function OwnMail() {
  const user = await getUser();
  return (
    user &&
    can(user, "messages") && (
      <MailAlert key={user.id} userId={user.id} className={buttonClass} />
    )
  );
}

async function OwnMenu() {
  const user = await getUser();
  // The page sends anyone without a session to sign in.
  if (!user) return null;
  const profile = await loadProfile(user).catch((error: Error) => {
    console.error("Loading a profile failed:", error.message);
    return null;
  });
  const studentId =
    user.group === "student" && user.scope.type === "family"
      ? user.scope.studentIds[0]
      : undefined;
  return (
    <ProfileMenu
      username={user.username}
      group={user.group ? groups[user.group].label : "No group yet"}
      recordHref={studentId && `/dashboard/students/${studentId}/profile`}
      profile={profile}
    />
  );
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
        <div className="mx-auto flex h-16 max-w-page items-center justify-between">
          <span className="text-lg font-semibold">Portal</span>
          <div className="flex items-center gap-3">
            <TabsMenu className={buttonClass} />
            <Suspense>
              <OwnMail />
            </Suspense>
            <Suspense
              fallback={
                <span className="size-9 rounded-full bg-zinc-200 dark:bg-zinc-800" />
              }
            >
              <OwnMenu />
            </Suspense>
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
