import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "../../lib/session";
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

export default function SettingsPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">Settings</h1>
        <Suspense fallback={<p>Loading…</p>}>
          <Settings />
        </Suspense>
      </div>
    </main>
  );
}
