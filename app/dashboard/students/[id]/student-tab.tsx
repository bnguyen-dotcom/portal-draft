import { notFound, redirect } from "next/navigation";
import { type ReactNode, Suspense } from "react";
import { canSeeStudent, logAccess } from "../../../lib/access";
import { can, requireUser, type User } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { studentPath, tabsFor } from "./student-tabs";
import { type StudentTab as Tab, tabLabels } from "./tab-paths";

type Props = {
  params: Promise<{ id: string }>;
  tab: Tab;
  /** Draws the tab. It only runs for someone who may open it. */
  render: (id: string, user: User) => ReactNode;
};

async function Allowed({ params, tab, render }: Props) {
  const user = await requireUser();
  if (!can(user, "students")) return <NoAccess />;

  const { id } = await params;
  if (!(await canSeeStudent(user, id))) notFound();
  if (!tabsFor(user).includes(tab)) {
    // Every link to a record that doesn't name a tab lands on Overview.
    if (tab === "") redirect(studentPath(user, id));
    return (
      <div className="mt-6">
        <NoAccess />
      </div>
    );
  }
  await logAccess(user, "Viewed student", {
    studentId: id,
    detail: tabLabels[tab],
  });
  return render(id, user);
}

/**
 * One tab of a student's record. Layouts don't run again when someone changes
 * tabs, so each tab checks for itself who may see it.
 */
export default function StudentTab(props: Props) {
  return (
    <Suspense fallback={<p className="mt-6">Loading…</p>}>
      <Allowed {...props} />
    </Suspense>
  );
}
