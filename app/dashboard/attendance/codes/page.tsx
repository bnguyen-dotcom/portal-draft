import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { loadDistrictsAndSchools } from "../../../lib/attendance";
import { can, requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import CodesForm from "./codes-form";

export const metadata: Metadata = {
  title: "State codes | Portal",
};

async function Codes() {
  const user = await requireUser();
  if (!can(user, "edit_schools")) return <NoAccess />;

  const data = await loadDistrictsAndSchools().catch((error: Error) => {
    console.error("Loading state codes failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load the codes. Please try again later.
      </p>
    );
  }
  return data.districts.map((district) => (
    <CodesForm
      key={district.district_id}
      district={district}
      schools={data.schools.filter(
        (school) => school.district_id === district.district_id,
      )}
    />
  ));
}

export default function CodesPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <Link
          href="/dashboard/attendance"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← Attendance
        </Link>
        <h1 className="text-3xl font-semibold tracking-tight">State codes</h1>
        <p className="mt-2 mb-6 text-sm text-zinc-600 dark:text-zinc-400">
          California gives every district and school a 7-digit code. Find yours
          in the{" "}
          <a
            href="https://www.cde.ca.gov/schooldirectory/"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-blue-600 hover:underline dark:text-blue-400"
          >
            California School Directory
          </a>
          : in the 14-digit CDS code, the first 7 digits are the district and
          the last 7 are the school. Codes that start with 99 are made up for
          the sample data.
        </p>
        <Suspense fallback={<p>Loading…</p>}>
          <Codes />
        </Suspense>
      </div>
    </main>
  );
}
