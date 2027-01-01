import { type ReactNode, Suspense } from "react";
import { can, requireUser, type User } from "../../lib/session";
import { NoAccess } from "../allowed";
import FamilyTabs from "../students/[id]/family-tabs";
import { areMessagesOn } from "./data";

export const LoadError = () => (
  <p role="alert" className="text-red-600 dark:text-red-400">
    Couldn&apos;t load your messages. Please try again later.
  </p>
);

/** Reports a failed load and returns undefined, so the page can say so. */
export const failed = (error: Error) => {
  console.error("Loading messages failed:", error.message);
  return undefined;
};

/** The signed-in person if they can use messages, or what to say instead. */
export async function checkMessages(): Promise<
  { user: User; notice?: undefined } | { user?: undefined; notice: ReactNode }
> {
  const user = await requireUser();
  if (can(user, "messages")) return { user };
  const isOn = await areMessagesOn().catch(() => true);
  return {
    notice: isOn ? (
      <NoAccess />
    ) : (
      <p>
        Messages are turned off for now. Nothing has been deleted: everything
        comes back when an admin turns them on again.
      </p>
    ),
  };
}

export default function MessagesFrame({
  title,
  children,
}: {
  title?: string;
  children: ReactNode;
}) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <FamilyTabs />
        {title && (
          <h1 className="mb-6 text-3xl font-semibold tracking-tight">
            {title}
          </h1>
        )}
        <Suspense fallback={<p>Loading…</p>}>{children}</Suspense>
      </div>
    </main>
  );
}
