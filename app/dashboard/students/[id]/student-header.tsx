import Link from "next/link";
import { canSeeStudent } from "../../../lib/access";
import { query } from "../../../lib/db";
import { isFamily } from "../../../lib/permissions";
import { getPhotoUrls } from "../../../lib/photos";
import { can, getUser, type User } from "../../../lib/session";
import { loadChildren } from "../../family";
import StudentPhoto from "../../student-photo";
import PhotoControls from "../../photo-controls";
import {
  finishPhotoUpload,
  removePhoto,
  startPhotoUpload,
} from "./photo-actions";
import StudentNav from "./student-nav";
import { tabsFor } from "./student-tabs";

async function loadHeader(id: string, user: User) {
  const [{ rows }, photos, family] = await Promise.all([
    query<{
      first_name: string;
      middle_name: string | null;
      last_name: string;
      student_id: string;
      status: string;
    }>(
      `SELECT first_name, middle_name, last_name, student_id, status
       FROM public.students WHERE id = $1`,
      [id],
    ),
    getPhotoUrls([id]),
    isFamily(user.group) ? loadChildren(user) : [],
  ]);
  return { student: rows[0], photoUrl: photos.get(id), family };
}

/**
 * The student's name, photo and tabs, above every tab. Shows nothing to
 * someone who may not see the student; the tab itself tells them why.
 */
export default async function StudentHeader({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [user, { id }] = await Promise.all([getUser(), params]);
  if (!user || !can(user, "students") || !(await canSeeStudent(user, id))) {
    return null;
  }
  const data = await loadHeader(id, user).catch((error: Error) => {
    console.error("Loading a student's header failed:", error.message);
    return null;
  });
  const student = data?.student;
  const canEdit = can(user, "edit_students");

  return (
    <>
      {!isFamily(user.group) && (
        <Link
          href="/dashboard/students"
          className="mb-6 inline-block text-sm font-medium hover:underline"
        >
          ← All students
        </Link>
      )}
      {student && (
        <div className="flex flex-wrap items-center gap-5">
          <StudentPhoto
            url={data.photoUrl}
            firstName={student.first_name}
            lastName={student.last_name}
            size="large"
          />
          <div className="min-w-0">
            <h1 className="text-3xl font-semibold tracking-tight break-words">
              {[student.first_name, student.middle_name, student.last_name]
                .filter(Boolean)
                .join(" ")}
            </h1>
            <p className="mt-2 text-zinc-600 dark:text-zinc-400">
              Student ID {student.student_id} · {student.status}
            </p>
            {canEdit && (
              <PhotoControls
                start={startPhotoUpload.bind(null, id)}
                finish={finishPhotoUpload.bind(null, id)}
                remove={removePhoto.bind(null, id)}
                hasPhoto={data.photoUrl !== undefined}
              />
            )}
          </div>
          {canEdit && (
            <Link
              href={`/dashboard/students/${id}/edit`}
              className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 sm:ml-auto sm:self-start"
            >
              Edit
            </Link>
          )}
        </div>
      )}
      <StudentNav
        id={id}
        tabs={tabsFor(user)}
        isMain={isFamily(user.group)}
        family={(data?.family ?? []).map((child) => ({
          id: child.id,
          name: child.first_name,
        }))}
      />
    </>
  );
}
