import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "../../lib/session";
import { boxClass, linkClass, mutedClass } from "../grades/styles";
import { areMessagesOn } from "../messages/data";
import FamilyTabs from "../students/[id]/family-tabs";
import MessagesSwitch from "./messages-switch";
import SettingsForm from "./settings-form";

export const metadata: Metadata = {
  title: "Settings | Portal",
};

async function Settings() {
  const user = await requireUser();
  return (
    <SettingsForm
      saved={user.look}
      birthday={user.birthday}
      isStudent={user.group === "student"}
    />
  );
}

/** What an admin can change for the whole portal. */
async function PortalSettings() {
  const user = await requireUser();
  if (user.group !== "admin") return null;
  const isOn = await areMessagesOn().catch((error: Error) => {
    console.error("Loading the portal's settings failed:", error.message);
    return null;
  });
  return (
    <section className={`mb-8 p-5 ${boxClass}`}>
      <h2 className="text-xl font-semibold">For everyone in the portal</h2>
      <h3 className="mt-4 font-semibold">
        Messages {isOn !== null && (isOn ? "are on" : "are off")}
      </h3>
      <p className={`mt-1 mb-4 max-w-xl ${mutedClass}`}>
        Turning messages off hides the Messages tab from everyone and stops new
        ones. Nothing is deleted: every message is there again when you turn
        them back on. To choose which groups can use them, go to Users → What
        groups can see.
      </p>
      {isOn === null ? (
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load this setting. Please try again later.
        </p>
      ) : (
        <MessagesSwitch isOn={isOn} />
      )}
      {user.canBackUp && (
        <>
          <h3 className="mt-6 font-semibold">Backups</h3>
          <p className={`mt-1 mb-2 max-w-xl ${mutedClass}`}>
            Download every record in the portal, or put a backup back.
          </p>
          <Link href="/dashboard/settings/backups" className={linkClass}>
            Open backups
          </Link>
        </>
      )}
    </section>
  );
}

export default function SettingsPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <FamilyTabs />
      </div>
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">Settings</h1>
        <Suspense fallback={<p>Loading…</p>}>
          <PortalSettings />
          <Settings />
        </Suspense>
      </div>
    </main>
  );
}
