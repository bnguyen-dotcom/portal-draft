import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can, requireUser } from "../../../../../lib/session";
import { isUuid } from "../../../../../lib/uuid";
import { NoAccess } from "../../../../allowed";
import { linkClass, mutedClass } from "../../../../grades/styles";
import RecordForm from "../../../../record-form";
import { updateGuardian } from "../actions";
import { findGuardian, loadChanges, loadSiblings, type Values } from "../data";
import RemoveButton from "../remove-button";
import { guardianDetails, guardianFields } from "../rules";

export const metadata: Metadata = {
  title: "Edit guardian | Portal",
};

const show = (value: string | boolean | null) =>
  typeof value === "boolean" ? (value ? "yes" : "no") : (value ?? "none");

/** Such as "Can view records: yes to no". */
const describe = (before: Values, after: Values) =>
  guardianDetails
    .filter(({ name }) => before[name] !== after[name])
    .map(
      ({ name, label }) =>
        `${label}: ${show(before[name])} to ${show(after[name])}`,
    )
    .join(". ");

async function EditGuardian({
  params,
}: Pick<
  PageProps<"/dashboard/students/[id]/guardians/[guardianId]">,
  "params"
>) {
  const user = await requireUser();
  if (!can(user, "edit_students")) return <NoAccess />;
  const { id, guardianId: encoded } = await params;
  const guardianId = decodeURIComponent(encoded);
  if (!isUuid(id)) notFound();
  const data = await Promise.all([
    findGuardian(user, id, guardianId),
    loadSiblings(user, guardianId),
    loadChanges(id, guardianId),
  ]).catch((error: Error) => {
    console.error("Loading a guardian failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this guardian. Please try again later.
      </p>
    );
  }
  const [guardian, siblings, changes] = data;
  if (!guardian) notFound();

  const profile = `/dashboard/students/${id}/profile`;
  const name = `${guardian.first_name} ${guardian.last_name}`;
  const { accounts, student } = guardian;
  return (
    <>
      <Link
        href={profile}
        className="mb-6 inline-block text-sm font-medium hover:underline"
      >
        ← {student}
      </Link>
      <h1 className="mb-2 text-2xl font-semibold tracking-tight">
        Edit guardian
      </h1>
      <p className="mb-6">
        {name}, for {student}.{" "}
        {accounts.length === 0
          ? "They don't have a portal account linked to this student."
          : `Portal account: ${accounts.join(", ")}.`}
      </p>
      <RecordForm
        key={guardian.version}
        action={updateGuardian.bind(
          null,
          id,
          guardian.guardian_id,
          guardian.version,
        )}
        fields={guardianFields}
        options={{}}
        initialValues={Object.fromEntries(
          guardianDetails.map((field) => {
            const value = guardian[field.name as keyof typeof guardian];
            return [
              field.name,
              typeof value === "boolean"
                ? value
                  ? "on"
                  : ""
                : String(value ?? ""),
            ];
          }),
        )}
        cancelHref={profile}
      />

      <section className={`mt-8 ${mutedClass}`}>
        <h2 className="mb-2 font-semibold">
          When you turn off &quot;Can view records&quot;
        </h2>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            They stop seeing {student} in the portal right away, including
            grades, attendance and documents. Turn it back on to undo it.
          </li>
          <li>
            They can still sign in, and keep messages they already have. Anyone
            in those conversations can still reply to each other.
          </li>
          <li>
            It only covers {student}. Each child has their own entry, and
            picking up is a separate choice.
          </li>
          <li>
            Parents usually have a right to see their child&apos;s records, even
            after a divorce. Check the court order, or ask your district, before
            you turn it off.
          </li>
        </ul>
      </section>

      {siblings.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Their other children</h2>
          <ul className="space-y-1 text-sm">
            {siblings.map((sibling) => (
              <li key={sibling.guardian_id}>
                <Link
                  href={`/dashboard/students/${sibling.student_uuid}/guardians/${encodeURIComponent(sibling.guardian_id)}`}
                  className={linkClass}
                >
                  {sibling.student}
                </Link>{" "}
                ({sibling.can_view_records ? "can" : "can't"} view records)
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-2 font-semibold">Added by mistake?</h2>
        <p className={`mb-3 ${mutedClass}`}>
          Removing takes {name} off {student}&apos;s profile
          {accounts.length > 0 && " and unlinks their portal account"}. If a
          court limits their access, turn off &quot;Can view records&quot;
          instead, so that staff can still see it.
        </p>
        <RemoveButton
          studentId={id}
          guardianId={guardian.guardian_id}
          version={guardian.version}
          question={`Remove ${name} from ${student}? To undo this, you'd have to add them again${accounts.length > 0 ? ", and an admin would have to link their account again" : ""}.`}
        />
      </section>

      {changes.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-2 font-semibold">Changes</h2>
          <ul className="divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
            {changes.map((change) => (
              <li key={change.change_id} className="py-2 break-words">
                {describe(change.old_values, change.new_values)}
                {change.reason && (
                  <span className="block">Reason: {change.reason}</span>
                )}
                <span className={`block ${mutedClass}`}>
                  {change.changed_by} on {change.changed_at}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function EditGuardianPage({
  params,
}: PageProps<"/dashboard/students/[id]/guardians/[guardianId]">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<p>Loading…</p>}>
          <EditGuardian params={params} />
        </Suspense>
      </div>
    </main>
  );
}
