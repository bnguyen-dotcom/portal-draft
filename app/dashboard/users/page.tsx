import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { groups } from "../../lib/permissions";
import { requireUser } from "../../lib/session";
import { NoAccess } from "../allowed";
import { loadPeople, loadPlaces } from "./data";
import InviteForm from "./invite-form";

export const metadata: Metadata = {
  title: "Users | Portal",
};

async function People() {
  const user = await requireUser();
  if (user.group !== "admin") return <NoAccess />;

  const data = await Promise.all([loadPeople(), loadPlaces()]).catch(
    (error: Error) => {
      console.error("Loading users failed:", error.message);
      return null;
    },
  );
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load users. Please try again later.
      </p>
    );
  }
  const [people, places] = data;

  return (
    <>
      <div className="overflow-x-auto rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              {["Person", "Group", "Schools or students", "Access"].map((heading) => (
                <th
                  key={heading}
                  scope="col"
                  className="px-4 py-3 font-semibold"
                >
                  {heading}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-900">
            {people.map((person) => (
              <tr key={person.user_id}>
                <td className="px-4 py-3">
                  <Link
                    href={`/dashboard/users/${person.user_id}`}
                    className="font-medium text-blue-600 hover:underline dark:text-blue-400"
                  >
                    {person.full_name ?? person.username}
                  </Link>
                  {person.user_id === user.id && " (you)"}
                  {person.full_name && (
                    <span className="block text-zinc-600 dark:text-zinc-400">
                      {person.username}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {person.group_name
                    ? groups[person.group_name].label
                    : "None yet"}
                  {Object.keys(person.overrides).length > 0 && (
                    <span className="block text-zinc-600 dark:text-zinc-400">
                      With exceptions
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  {person.group_name === "admin" ||
                  person.group_name === "district"
                    ? "All"
                    : (person.places ?? "None yet")}
                </td>
                <td className="px-4 py-3">{person.is_active ? "On" : "Off"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
        Accounts made in AWS show up here after they first sign in.
      </p>
      <section className="mt-10">
        <h2 className="mb-4 text-xl font-semibold">Invite someone</h2>
        <InviteForm key={people.length} {...places} />
      </section>
    </>
  );
}

export default function UsersPage() {
  return (
    <Suspense fallback={<p>Loading users…</p>}>
      <People />
    </Suspense>
  );
}
