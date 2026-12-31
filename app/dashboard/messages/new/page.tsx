import type { Metadata } from "next";
import { isFamily } from "../../../lib/permissions";
import { BackLink } from "../../grades/parts";
import { boxClass, mutedClass } from "../../grades/styles";
import ComposeForm from "../compose-form";
import MessagesFrame, { checkMessages, failed, LoadError } from "../frame";
import { findContacts, loadTargets } from "../people";

export const metadata: Metadata = {
  title: "New message | Portal",
};

async function NewMessage({
  searchParams,
}: Pick<PageProps<"/dashboard/messages/new">, "searchParams">) {
  const { user, notice } = await checkMessages();
  if (!user) return notice;
  const { to } = await searchParams;
  const loaded = await Promise.all([
    loadTargets(user),
    typeof to === "string" ? findContacts(user, "", [to]) : [],
  ]).catch(failed);
  if (!loaded) return <LoadError />;
  const [targets, first] = loaded;
  return (
    <>
      <BackLink href="/dashboard/messages" label="Messages" />
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">
        New message
      </h1>
      {isFamily(user.group) && (
        <p className={`mb-4 ${mutedClass}`}>
          You can write to{" "}
          {user.group === "student" ? "your" : "your children's"} teachers and
          school office.
        </p>
      )}
      <div className={`p-5 ${boxClass}`}>
        <ComposeForm targets={targets} first={first} />
      </div>
    </>
  );
}

export default function NewMessagePage({
  searchParams,
}: PageProps<"/dashboard/messages/new">) {
  return (
    <MessagesFrame>
      <NewMessage searchParams={searchParams} />
    </MessagesFrame>
  );
}
