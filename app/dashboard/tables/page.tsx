import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "../../lib/session";
import { NoAccess } from "../allowed";
import DatabaseView from "../database-view";
import { mutedClass } from "../grades/styles";

export const metadata: Metadata = {
  title: "All tables | Portal",
};

async function Tables({
  searchParams,
}: Pick<PageProps<"/dashboard/tables">, "searchParams">) {
  const user = await requireUser();
  if (user.group !== "admin") return <NoAccess />;

  const urlParams = await searchParams;
  const { table } = urlParams;
  return (
    <>
      <p className={`mb-6 max-w-2xl ${mutedClass}`}>
        Messages and families&apos; absence notes are private, so they
        aren&apos;t listed here. Each table you open is saved in the activity
        log.
      </p>
      <DatabaseView
        user={user}
        table={typeof table === "string" ? table : undefined}
        urlParams={urlParams}
      />
    </>
  );
}

export default function TablesPage({
  searchParams,
}: PageProps<"/dashboard/tables">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <h1 className="mb-2 text-3xl font-semibold tracking-tight">
          All tables
        </h1>
        <Suspense fallback={<p>Loading data…</p>}>
          <Tables searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
