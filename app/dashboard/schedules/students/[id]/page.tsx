import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { canSeeSchedules, canSeeStudent } from "../../../../lib/access";
import { hasPeriods } from "../../../../lib/attendance-kinds";
import { can, requireUser } from "../../../../lib/session";
import { NoAccess } from "../../../allowed";
import { BackLink } from "../../../grades/parts";
import { boxClass, linkClass, mutedClass } from "../../../grades/styles";
import { summarizeCredits } from "../../../students/[id]/grades";
import { studentPath } from "../../../students/[id]/student-tabs";
import {
  countByClass,
  loadCredits,
  loadSchedule,
  loadStudentSchool,
  periodsOf,
  type ScheduledClass,
  scheduleHref,
  studentScheduleHref,
} from "../../data";
import Moves from "../../moves";
import { failed, formatRoom, LoadError } from "../../parts";
import ClassForm, { type Option } from "./class-form";

export const metadata: Metadata = {
  title: "Student schedule | Portal",
};

async function StudentGrid({
  params,
  searchParams,
}: PageProps<"/dashboard/schedules/students/[id]">) {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;

  const [{ id }, requested] = await Promise.all([params, searchParams]);
  const isVisible = await canSeeStudent(user, id).catch(failed);
  if (isVisible === undefined) return <LoadError />;
  if (!isVisible) notFound();
  const school = await loadStudentSchool(id).catch(failed);
  if (school === undefined) return <LoadError />;
  if (school === null) {
    return <p>This student isn&apos;t enrolled this school year.</p>;
  }
  const { school_id: schoolId, school_name, grade } = school;
  // Elementary students get a teacher rather than a class for each period.
  if (!hasPeriods(grade)) {
    redirect(scheduleHref(schoolId, { view: "elementary", grade }));
  }

  const [schedule, finished] = await Promise.all([
    loadSchedule(schoolId).catch(failed),
    loadCredits(id).catch(failed),
  ]);
  const student = schedule?.students.find((item) => item.id === id);
  if (!schedule || !finished || !student) return <LoadError />;

  const canEdit = can(user, "assign_classes");
  const teachers = new Map(
    schedule.teachers.map((teacher) => [teacher.teacher_id, teacher]),
  );
  const own = schedule.classes.filter(({ class_id }) =>
    student.class_ids.includes(class_id),
  );
  const counts = countByClass(schedule, grade);
  const describe = (item: ScheduledClass) =>
    [teachers.get(item.teacher_id)?.name, formatRoom(item.room)]
      .filter(Boolean)
      .join(" · ");
  const optionsFor = (period: number, current?: ScheduledClass): Option[] =>
    schedule.classes
      .filter(
        (item) =>
          item.period === period &&
          item !== current &&
          teachers.get(item.teacher_id)?.is_active,
      )
      .map((item) => ({
        id: item.class_id,
        course: item.course_name,
        detail: describe(item),
        count: counts.get(item.class_id)?.all ?? 0,
        seats: item.seat_limit,
        isUsual: (counts.get(item.class_id)?.inGrade ?? 0) > 0,
        alsoIn:
          own.find(
            (other) =>
              other.course_name === item.course_name && other !== current,
          )?.period ?? null,
      }));
  const credits = own.reduce((sum, item) => sum + Number(item.credits ?? 0), 0);

  return (
    <>
      <BackLink
        href={scheduleHref(schoolId, { view: "students", grade })}
        label={`${school_name}, grade ${grade}`}
      />
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {student.name}
      </h1>
      <p className={`mt-1 mb-6 ${mutedClass}`}>
        Grade {grade} · {school_name} · {schedule.year} ·{" "}
        <Link href={studentPath(user, id)} className={linkClass}>
          Open student record
        </Link>
      </p>
      {Number(grade) >= 9 && (
        <p className={`mb-4 px-4 py-3 text-sm ${boxClass}`}>
          <span className="font-medium">{credits.toFixed(1)} credits</span> in
          this schedule ·{" "}
          <span className="font-medium">
            {(summarizeCredits(finished)?.credits ?? 0).toFixed(1)} credits
          </span>{" "}
          earned so far
        </p>
      )}
      <ul className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}>
        {periodsOf(schedule).map((period) => {
          const item = own.find((other) => other.period === period);
          const isOpen = canEdit && requested.period === String(period);
          return (
            <li key={period} className="px-4 py-3">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 gap-4">
                  <span className="w-16 shrink-0 text-sm font-medium">
                    Period {period}
                  </span>
                  {item ? (
                    <span className="min-w-0">
                      <Link
                        href={`/dashboard/schedules/${item.class_id}`}
                        className={linkClass}
                      >
                        {item.course_name}
                      </Link>
                      <span className={`block ${mutedClass}`}>
                        {describe(item)}
                      </span>
                    </span>
                  ) : (
                    <span className="font-medium text-amber-700 dark:text-amber-400">
                      No class
                    </span>
                  )}
                </div>
                {canEdit && !isOpen && (
                  <Link
                    href={studentScheduleHref(id, period)}
                    scroll={false}
                    aria-label={`${item ? "Change" : "Add"} period ${period}`}
                    className={`shrink-0 text-sm ${linkClass}`}
                  >
                    {item ? "Change" : "Add class"}
                  </Link>
                )}
              </div>
              {isOpen && (
                <ClassForm
                  studentId={id}
                  schoolId={schoolId}
                  grade={grade}
                  period={period}
                  current={item?.class_id ?? ""}
                  options={optionsFor(period, item)}
                  doneHref={studentScheduleHref(id)}
                />
              )}
            </li>
          );
        })}
      </ul>
      <Moves user={user} studentId={id} />
    </>
  );
}

export default function StudentSchedulePage(
  props: PageProps<"/dashboard/schedules/students/[id]">,
) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <StudentGrid {...props} />
    </Suspense>
  );
}
