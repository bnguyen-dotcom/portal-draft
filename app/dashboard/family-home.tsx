import Link from "next/link";
import { logAccess, visibleStudents } from "../lib/access";
import { query } from "../lib/db";
import { getPhotoUrls } from "../lib/photos";
import { can, type User } from "../lib/session";
import { NoAccess } from "./allowed";
import StudentPhoto from "./student-photo";
import StudentRecord from "./students/[id]/student-record";

type Child = {
  id: string;
  first_name: string;
  last_name: string;
  school: string | null;
};

async function loadChildren(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<Child>(
    `SELECT s.id, s.first_name, s.last_name, (
       SELECT sc.school_name || ' · ' || CASE e.grade_level
         WHEN 'K' THEN 'Kindergarten' ELSE 'Grade ' || e.grade_level END
       FROM public.enrollments e JOIN public.schools sc USING (school_id)
       WHERE e.student_uuid = s.id
       ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1
     ) AS school
     FROM public.students s WHERE ${visibleStudents(user, "s.id", params)}
     ORDER BY s.first_name, s.last_name, s.id`,
    params,
  );
  return rows;
}

/** A student's own record, or a parent's children to choose from. */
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
  if (children.length === 1) {
    const [{ id }] = children;
    await logAccess(user, "Viewed student", { studentId: id });
    return <StudentRecord id={id} user={user} />;
  }

  const photos = await getPhotoUrls(children.map((child) => child.id));
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">Your children</h1>
      <ul className="mt-8 grid gap-4 sm:grid-cols-2">
        {children.map((child) => (
          <li key={child.id}>
            <Link
              href={`/dashboard/students/${child.id}`}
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
          </li>
        ))}
      </ul>
    </>
  );
}
