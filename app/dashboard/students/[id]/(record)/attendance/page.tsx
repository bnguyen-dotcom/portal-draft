import type { Metadata } from "next";
import Card from "../../card";
import StudentAttendance from "../../student-attendance";
import StudentTab from "../../student-tab";

export const metadata: Metadata = {
  title: "Student attendance | Portal",
};

export default function AttendancePage({
  params,
}: PageProps<"/dashboard/students/[id]/attendance">) {
  return (
    <StudentTab
      params={params}
      tab="attendance"
      render={(id) => (
        <Card title="Attendance">
          <StudentAttendance studentId={id} />
        </Card>
      )}
    />
  );
}
