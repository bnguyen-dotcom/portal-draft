import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { loadGroupSettings } from "../data";
import GroupsForm from "./groups-form";

export const metadata: Metadata = {
  title: "What groups can see | Portal",
};

const intro = (
  <p className="mb-6 text-sm text-zinc-600 dark:text-zinc-400">
    Choose what each group can see and change. Admins can always do everything.
    To make an exception for one person, open them under People.
  </p>
);

async function Groups() {
  const user = await requireUser();
  if (user.group !== "admin") return <NoAccess />;

  const settings = await loadGroupSettings().catch((error: Error) => {
    console.error("Loading group settings failed:", error.message);
    return null;
  });
  if (!settings) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load the settings. Please try again later.
      </p>
    );
  }
  return (
    <>
      {intro}
      <GroupsForm settings={settings} />
    </>
  );
}

export default function GroupsPage() {
  return (
    <>
      <Suspense fallback={<p>Loading…</p>}>
        <Groups />
      </Suspense>
    </>
  );
}
