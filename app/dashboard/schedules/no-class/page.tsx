import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { canSeeSchedules } from "../../../lib/access";
import { requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import { BackLink } from "../../grades/parts";
import { mutedClass } from "../../grades/styles";
import {
  loadSchedule,
  loadSchools,
  periodsOf,
  scheduleHref,
  studentScheduleHref,
  withoutClass,
} from "../data";
import { countStudents, failed, LoadError, StudentNames } from "../parts";

export const metadata: Metadata = {
  title: "No class | Portal",
};

async function Missing({
  searchParams,
}: Pick<PageProps<"/dashboard/schedules/no-class">, "searchParams">) {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;

  const requested = await searchParams;
  const schools = await loadSchools(user).catch(failed);
  if (!schools) return <LoadError />;
  const school = schools.find(
    (item) => item.has_periods && item.school_id === requested.school,
  );
  if (!school) notFound();
  const schedule = await loadSchedule(school.school_id).catch(failed);
  if (!schedule) return <LoadError />;
  const period = periodsOf(schedule).find(
    (item) => String(item) === requested.period,
  );
  if (!period) notFound();

  const grade = schedule.students.find(
    (student) => student.grade === requested.grade,
  )?.grade;
  const students = withoutClass(schedule, period, grade);
  return (
    <>
      <BackLink
        href={scheduleHref(school.school_id, { grade, period })}
        label={school.school_name}
      />
      <h1 className="text-3xl font-semibold tracking-tight">
        No class in period {period}
      </h1>
      <p className={`mt-1 mb-6 ${mutedClass}`}>
        {[grade && `Grade ${grade}`, countStudents(students.length)]
          .filter(Boolean)
          .join(" · ")}
      </p>
      {students.length > 0 ? (
        <StudentNames
          user={user}
          students={students}
          href={(id) => studentScheduleHref(id, period)}
        />
      ) : (
        <p>Everyone has a class in this period.</p>
      )}
    </>
  );
}

export default function NoClassPage({
  searchParams,
}: PageProps<"/dashboard/schedules/no-class">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Missing searchParams={searchParams} />
    </Suspense>
  );
}
