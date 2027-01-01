import { randomUUID } from "node:crypto";
import type { Metadata } from "next";
import { isFamily } from "../../../lib/permissions";
import { isUuid } from "../../../lib/uuid";
import { mutedClass } from "../../grades/styles";
import ComposeForm from "../compose-form";
import { loadDraft } from "../drafts";
import MessagesFrame, { checkMessages, failed, LoadError } from "../frame";
import MailWindow from "../mail-window";
import { findContacts, loadTargets } from "../people";

export const metadata: Metadata = {
  title: "New message | Portal",
};

async function NewMessage({
  searchParams,
}: Pick<PageProps<"/dashboard/messages/new">, "searchParams">) {
  const { user, notice } = await checkMessages();
  if (!user) return notice;
  const { to, draft } = await searchParams;
  const draftId = typeof draft === "string" && isUuid(draft) ? draft : null;
  const load = async () => {
    const saved = draftId ? await loadDraft(user, { draftId }) : null;
    const ids = saved?.people ?? (typeof to === "string" ? [to] : []);
    const [targets, first] = await Promise.all([
      loadTargets(user),
      ids.length > 0 ? findContacts(user, "", ids) : [],
    ]);
    return { saved, targets, first };
  };
  const loaded = await load().catch(failed);
  if (!loaded) return <LoadError />;
  // A new one each time, so "New message" always starts with an empty form.
  const id = draftId ?? randomUUID();
  return (
    <MailWindow>
      <h1 className="mb-4 text-2xl font-semibold tracking-tight">
        New message
      </h1>
      {isFamily(user.group) && (
        <p className={`mb-4 ${mutedClass}`}>
          You can write to{" "}
          {user.group === "student" ? "your" : "your children's"} teachers and
          school office.
        </p>
      )}
      <ComposeForm key={id} draftId={id} {...loaded} />
    </MailWindow>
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
