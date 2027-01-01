import type { Metadata } from "next";
import Card from "../../card";
import { canReport } from "../../../../attendance/absences/data";
import FamilyReports from "../../../../attendance/absences/family-reports";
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
      render={(id, user) => (
        <>
          {canReport(user) && <FamilyReports user={user} studentId={id} />}
          <Card title="Attendance">
            <StudentAttendance studentId={id} />
          </Card>
        </>
      )}
    />
  );
}
