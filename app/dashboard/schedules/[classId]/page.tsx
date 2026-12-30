import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { canSeeSchedules } from "../../../lib/access";
import { can, requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { BackLink } from "../../grades/parts";
import { linkClass, mutedClass } from "../../grades/styles";
import { saveClassSeats } from "../actions";
import { loadClassSchool, loadSchedule, scheduleHref } from "../data";
import {
  countStudents,
  failed,
  formatRoom,
  LoadError,
  StudentNames,
} from "../parts";
import SeatsForm from "../seats-form";

export const metadata: Metadata = {
  title: "Class | Portal",
};

async function Roster({
  params,
}: Pick<PageProps<"/dashboard/schedules/[classId]">, "params">) {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;

  const { classId } = await params;
  const school = await loadClassSchool(user, classId).catch(failed);
  if (school === undefined) return <LoadError />;
  if (school === null) notFound();
  const schedule = await loadSchedule(school.school_id).catch(failed);
  if (!schedule) return <LoadError />;

  const item = schedule.classes.find(({ class_id }) => class_id === classId);
  if (!item) notFound();
  const teacher = schedule.teachers.find(
    ({ teacher_id }) => teacher_id === item.teacher_id,
  );
  const students = schedule.students.filter(({ class_ids }) =>
    class_ids.includes(classId),
  );
  return (
    <>
      <BackLink
        href={scheduleHref(school.school_id, {
          period: item.period ?? undefined,
        })}
        label={school.school_name}
      />
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {item.course_name}
      </h1>
      <p className={`mt-1 mb-6 ${mutedClass}`}>
        {[
          item.period !== null && `Period ${item.period}`,
          teacher?.name,
          formatRoom(item.room),
          schedule.year,
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4">
        <h2 className="text-lg font-semibold">
          {item.seat_limit === null
            ? countStudents(students.length)
            : `${students.length} of ${item.seat_limit} seats`}
        </h2>
        <Link href={`/dashboard/grades/${classId}`} className={linkClass}>
          Open gradebook
        </Link>
      </div>
      {can(user, "assign_classes") &&
        item.period !== null &&
        teacher?.is_active && (
          <div className="mb-4">
            <SeatsForm
              save={saveClassSeats.bind(null, school.school_id, classId)}
              name={item.course_name}
              seats={item.seat_limit}
            />
          </div>
        )}
      {students.length > 0 ? (
        <StudentNames user={user} students={students} />
      ) : (
        <p>Nobody is in this class yet.</p>
      )}
    </>
  );
}

export default function ClassPage({
  params,
}: PageProps<"/dashboard/schedules/[classId]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Roster params={params} />
    </Suspense>
  );
}
