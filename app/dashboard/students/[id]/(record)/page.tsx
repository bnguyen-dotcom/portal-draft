import type { Metadata } from "next";
import { Suspense } from "react";
import { isFamily } from "../../../../lib/permissions";
import { canReport } from "../../../attendance/absences/data";
import ReportLink from "../../../attendance/absences/report-link";
import CalendarCard from "../../../calendar/calendar-card";
import WithClock from "../../../clock/clock-card";
import Card from "../card";
import StudentChanges from "../student-changes";
import StudentDashboard from "../student-dashboard";
import StudentTab from "../student-tab";

export const metadata: Metadata = {
  title: "Student overview | Portal",
};

export default function OverviewPage({
  params,
}: PageProps<"/dashboard/students/[id]">) {
  return (
    <StudentTab
      params={params}
      tab=""
      render={(id, user) => {
        const cards = (
          <>
          <Suspense
            fallback={
              <Card title="To do">
                <p>Loading…</p>
              </Card>
            }
          >
            <StudentDashboard
              studentId={id}
              hasCalendar={isFamily(user.group)}
            />
          </Suspense>
          <Suspense
            fallback={
              <Card title="Recent changes">
                <p>Loading…</p>
              </Card>
            }
          >
            <StudentChanges studentId={id} />
          </Suspense>
          </>
        );
        if (!isFamily(user.group)) return cards;
        return (
          <WithClock user={user} studentId={id}>
            {canReport(user) && <ReportLink studentId={id} />}
            <CalendarCard user={user} studentId={id} />
            {cards}
          </WithClock>
        );
      }}
    />
  );
}
