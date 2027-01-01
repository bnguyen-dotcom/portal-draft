import Link from "next/link";
import { redirect } from "next/navigation";
import { getPhotoUrls } from "../lib/photos";
import { can, type User } from "../lib/session";
import { NoAccess } from "./allowed";
import { canReport } from "./attendance/absences/data";
import ReportLink from "./attendance/absences/report-link";
import CalendarCard from "./calendar/calendar-card";
import WithClock from "./clock/clock-card";
import { loadChildren } from "./family";
import StudentPhoto from "./student-photo";
import FamilyTabs from "./students/[id]/family-tabs";
import { studentPath } from "./students/[id]/student-tabs";

/** Opens a family's only student, or lists a parent's children. */
export default async function FamilyHome({ user }: { user: User }) {
  if (!can(user, "students")) return <NoAccess />;

  const children = await loadChildren(user).catch((error: Error) => {
    console.error("Loading a family's students failed:", error.message);
    return null;
  });
  if (!children) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load your records. Please try again later.
      </p>
    );
  }
  if (children.length === 0) {
    return (
      <p>
        There are no student records your account can view. If that&apos;s not
        right, contact the school.
      </p>
    );
  }
  if (children.length === 1) redirect(studentPath(user, children[0].id));

  const photos = await getPhotoUrls(children.map((child) => child.id));
  return (
    <>
      <FamilyTabs />
      <h1 className="text-3xl font-semibold tracking-tight">Your children</h1>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {children.map((child) => (
          <li key={child.id}>
            <Link
              href={studentPath(user, child.id)}
              className="flex items-center gap-4 rounded-xl border border-zinc-200 bg-white p-5 hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-blue-400"
            >
              <StudentPhoto
                url={photos.get(child.id)}
                firstName={child.first_name}
                lastName={child.last_name}
                size="large"
              />
              <span className="min-w-0">
                <span className="block text-lg font-semibold break-words">
                  {child.first_name} {child.last_name}
                </span>
                <span className="block text-sm text-zinc-600 dark:text-zinc-400">
                  {child.school ?? "Not enrolled yet"}
                </span>
              </span>
            </Link>
            {canReport(user) && (
              <ReportLink studentId={child.id} name={child.first_name} />
            )}
          </li>
        ))}
      </ul>
      <WithClock user={user}>
        <CalendarCard user={user} />
      </WithClock>
    </>
  );
}
