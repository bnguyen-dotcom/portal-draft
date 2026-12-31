import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { needsTwoStep } from "../../../lib/permissions";
import { requireUser } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";
import { NoAccess } from "../../allowed";
import {
  loadFamilyChoices,
  loadGroupSettings,
  loadPerson,
  loadPlaces,
} from "../data";
import PersonForm from "./person-form";
import ResetTwoStep from "./reset-two-step";

export const metadata: Metadata = {
  title: "User | Portal",
};

async function Person({
  params,
}: Pick<PageProps<"/dashboard/users/[id]">, "params">) {
  const user = await requireUser();
  if (user.group !== "admin") return <NoAccess />;

  const { id } = await params;
  if (!isUuid(id)) notFound();
  const data = await Promise.all([
    loadPerson(id).then(
      async (person) =>
        person && {
          ...person,
          students: await loadFamilyChoices("student", {
            ids: person.student_ids,
          }),
          guardians: await loadFamilyChoices("parent", {
            ids: person.guardian_ids,
          }),
        },
    ),
    loadGroupSettings(),
    loadPlaces(),
  ]).catch((error: Error) => {
    console.error("Loading a user failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this person. Please try again later.
      </p>
    );
  }
  const [person, settings, places] = data;
  if (!person) notFound();

  return (
    <>
      <h2 className="text-2xl font-semibold break-words">
        {person.full_name ?? person.username}
      </h2>
      <p className="mt-1 mb-6 text-sm text-zinc-600 dark:text-zinc-400">
        Signs in as {person.username}
        {needsTwoStep(person.group_name) &&
          (person.has_two_step
            ? " · Two-step sign-in is set up"
            : person.skips_two_step
              ? " · Doesn’t need two-step sign-in"
              : " · Will set up two-step sign-in next time they sign in")}
      </p>
      {id === user.id ? (
        <p>
          This is you. To avoid locking yourself out, ask another admin to
          change your access.
        </p>
      ) : (
        <>
          <PersonForm person={person} settings={settings} {...places} />
          <ResetTwoStep
            id={id}
            name={person.full_name ?? person.username}
            isSetUp={person.has_two_step}
          />
        </>
      )}
    </>
  );
}

export default function PersonPage({
  params,
}: PageProps<"/dashboard/users/[id]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Person params={params} />
    </Suspense>
  );
}
