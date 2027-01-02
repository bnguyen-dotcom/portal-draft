import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { boxClass, mutedClass, primaryClass } from "../../grades/styles";
import { loadRestores } from "./data";
import PutBack from "./put-back";

export const metadata: Metadata = {
  title: "Backups | Portal",
};

async function Backups() {
  const user = await requireUser();
  if (!user.canBackUp) return <NoAccess />;
  const restores = await loadRestores().catch((error: Error) => {
    console.error("Loading the restores failed:", error.message);
    return null;
  });
  if (!restores) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this page. Please try again later.
      </p>
    );
  }
  return (
    <>
      <section className={`mb-8 p-5 ${boxClass}`}>
        <h2 className="text-xl font-semibold">Download a backup</h2>
        <p className={`mt-1 mb-4 ${mutedClass}`}>
          One file with every record in the portal, private messages included.
          Anyone who has it can read it, so keep it somewhere safe. Uploaded
          files, photos and sign-in passwords aren&apos;t in it.
        </p>
        {/* Not a Link: it's a file, and must not load ahead of time. */}
        <a
          href="/dashboard/settings/backups/download"
          download
          className={`inline-flex items-center ${primaryClass}`}
        >
          Download backup
        </a>
        <p className={`mt-3 ${mutedClass}`}>
          It can take up to a minute. Each download is saved in the activity
          log.
        </p>
      </section>

      <section className={`mb-8 p-5 ${boxClass}`}>
        <h2 className="text-xl font-semibold">Put a backup back</h2>
        <p className={`mt-1 mb-4 ${mutedClass}`}>
          This replaces the records in the portal with the ones in the file.
          User accounts, what each group can see and the activity log stay as
          they are now.
        </p>
        <PutBack
          copies={restores
            .filter(({ is_done, has_copy }) => is_done && has_copy)
            .map(({ restore_id, started_at }) => ({
              restoreId: restore_id,
              startedAt: started_at,
            }))}
        />
      </section>

      {restores.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl font-semibold">History</h2>
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {restores.map((restore) => (
              <li key={restore.restore_id} className="py-2">
                {restore.is_done
                  ? `Went back to ${restore.backup_at}`
                  : `Going back to ${restore.backup_at} didn't finish, so nothing changed`}
                <span className={`block ${mutedClass}`}>
                  {restore.started_by} on {restore.started_at}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function BackupsPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/dashboard/settings"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← Settings
        </Link>
        <h1 className="mb-6 text-3xl font-semibold tracking-tight">Backups</h1>
        <Suspense fallback={<p>Loading…</p>}>
          <Backups />
        </Suspense>
      </div>
    </main>
  );
}
