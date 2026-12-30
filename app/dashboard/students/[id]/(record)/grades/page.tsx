import type { Metadata } from "next";
import { Suspense } from "react";
import { isFamily } from "../../../../../lib/permissions";
import { StudentGrades } from "../../student-classes";
import { StudentWhatIf } from "../../student-dashboard";
import StudentTab from "../../student-tab";

export const metadata: Metadata = {
  title: "Student grades | Portal",
};

export default function GradesPage({
  params,
}: PageProps<"/dashboard/students/[id]/grades">) {
  return (
    <StudentTab
      params={params}
      tab="grades"
      render={(id, user) => (
        <StudentGrades studentId={id} user={user}>
          {isFamily(user.group) && (
            <Suspense fallback={null}>
              <StudentWhatIf studentId={id} />
            </Suspense>
          )}
        </StudentGrades>
      )}
    />
  );
}
