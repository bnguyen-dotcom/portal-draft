import type { Metadata } from "next";
import StudentAssignments from "../../student-assignments";
import { StudentSchedule } from "../../student-classes";
import StudentTab from "../../student-tab";
import { StudentNextYear } from "../../../../schedules/next-year/published";

export const metadata: Metadata = {
  title: "Student classes | Portal",
};

export default function ClassesPage({
  params,
}: PageProps<"/dashboard/students/[id]/classes">) {
  return (
    <StudentTab
      params={params}
      tab="classes"
      render={(id, user) => (
        <StudentSchedule studentId={id} user={user}>
          <StudentNextYear studentId={id} />
          <StudentAssignments studentId={id} />
        </StudentSchedule>
      )}
    />
  );
}
