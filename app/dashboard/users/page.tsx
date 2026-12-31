import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { groups } from "../../lib/permissions";
import { requireUser } from "../../lib/session";
import { NoAccess } from "../allowed";
import DataTable from "../lists/data-table";
import type { Column } from "../lists/table-state";
import { loadPeople, loadPlaces } from "./data";
import InviteForm from "./invite-form";

export const metadata: Metadata = {
  title: "Users | Portal",
};

const columns: Column[] = [
  { key: "person", label: "Person" },
  { key: "group", label: "Group", pick: true },
  { key: "places", label: "Schools or students" },
  { key: "access", label: "Access", pick: true },
];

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
      <DataTable
        columns={columns}
        rows={people.map((person) => {
          const group = person.group_name
            ? groups[person.group_name].label
            : "None yet";
          const places =
            person.group_name === "admin" || person.group_name === "district"
              ? "All"
              : (person.places ?? "None yet");
          return {
            id: person.user_id,
            values: [
              [person.full_name, person.username].filter(Boolean).join(" "),
              group,
              places,
              person.is_active ? "On" : "Off",
            ],
            cells: [
              <div key="person">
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
              </div>,
              <div key="group">
                {group}
                {Object.keys(person.overrides).length > 0 && (
                  <span className="block text-zinc-600 dark:text-zinc-400">
                    With exceptions
                  </span>
                )}
              </div>,
            ],
          };
        })}
      />
      <p className="mt-3 text-sm text-zinc-600 dark:text-zinc-400">
        Accounts made in AWS show up here after they first sign in.
      </p>
      <section className="mt-10">
        <h2 className="mb-4 text-xl font-semibold">Invite someone</h2>
        <InviteForm {...places} />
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
