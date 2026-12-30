import type { Metadata } from "next";
import StudentProfile from "../../student-profile";
import StudentTab from "../../student-tab";

export const metadata: Metadata = {
  title: "Student profile | Portal",
};

export default function ProfilePage({
  params,
}: PageProps<"/dashboard/students/[id]/profile">) {
  return (
    <StudentTab
      params={params}
      tab="profile"
      render={(id, user) => <StudentProfile id={id} user={user} />}
    />
  );
}
