import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { MAX_FILE_MB } from "../../../../../../lib/documents";
import { today } from "../../../../../../lib/school-calendar";
import type { User } from "../../../../../../lib/session";
import { loadStudentAssignment } from "../../../../../assignments/data";
import FileLinks from "../../../../../assignments/file-links";
import HandIn from "../../../../../assignments/hand-in";
import Materials from "../../../../../assignments/materials";
import { formatScore, termLabels } from "../../../../../grades/rules";
import { linkClass, mutedClass } from "../../../../../grades/styles";
import Card from "../../../card";
import StudentTab from "../../../student-tab";
import { tabPath } from "../../../tab-paths";

export const metadata: Metadata = {
  title: "Assignment | Portal",
};

type Params = PageProps<"/dashboard/students/[id]/classes/[assignmentId]">;

async function Assignment({
  studentId,
  user,
  params,
}: {
  studentId: string;
  user: User;
  params: Params["params"];
}) {
  const { assignmentId } = await params;
  const item = await loadStudentAssignment(
    user,
    studentId,
    assignmentId,
    today(),
  ).catch((error: Error) => {
    console.error("Loading an assignment failed:", error.message);
    return undefined;
  });
  if (item === undefined) {
    return (
      <Card title="Assignment">
        <p role="alert" className="text-red-600 dark:text-red-400">
          Couldn&apos;t load this assignment. Please try again later.
        </p>
      </Card>
    );
  }
  if (item === null) notFound();

  const isOwn = user.group === "student";
  const canChange =
    isOwn && item.is_open && (item.hand_in !== "none" || !!item.submitted);
  const hasMaterials =
    item.instructions || item.links.length > 0 || item.files.length > 0;
  return (
    <>
      <p className="mt-6">
        <Link href={tabPath(studentId, "classes")} className={linkClass}>
          ← Classes
        </Link>
      </p>
      <Card title={item.title}>
        <p className={`-mt-3 mb-4 ${mutedClass}`}>
          {item.course_name}, {item.teacher} · {termLabels[item.term]} · Due{" "}
          {item.due_on}
          {item.scale === "percent" && ` · ${item.points} points`}
        </p>
        {hasMaterials ? (
          <Materials
            instructions={item.instructions}
            links={item.links}
            files={item.files}
          />
        ) : (
          <p>The teacher hasn&apos;t added instructions, links or files.</p>
        )}
      </Card>

      <Card title={isOwn ? "Your work" : "Student's work"}>
        <p className="mb-4">
          {item.submitted ? (
            <>
              <span className="font-medium text-green-700 dark:text-green-400">
                {item.work.length > 0 ? "Handed in" : "Marked done"}
              </span>{" "}
              {item.submitted}
              {item.is_late && (
                <span className="font-medium text-red-600 dark:text-red-400">
                  {" "}
                  · Late
                </span>
              )}
            </>
          ) : item.hand_in === "none" ? (
            "There's nothing to hand in here."
          ) : (
            "Not handed in yet."
          )}
          {item.score !== "" && (
            <>
              {" "}
              · Score:{" "}
              <span className="font-medium">
                {formatScore(item.score, item.scale, item.points)}
              </span>
            </>
          )}
        </p>
        {canChange ? (
          <>
            {item.hand_in === "online" && !item.submitted && (
              <p className={`mb-4 ${mutedClass}`}>
                Do this one on the teacher&apos;s link, then mark it done here
                so they know.
              </p>
            )}
            <HandIn
              assignmentId={item.assignment_id}
              studentId={studentId}
              kind={item.hand_in}
              isHandedIn={item.submitted !== null}
              files={item.work}
              maxMegabytes={MAX_FILE_MB}
            />
          </>
        ) : (
          <>
            {item.work.length > 0 &&
              (item.can_open ? (
                <FileLinks files={item.work} />
              ) : (
                <p className={mutedClass}>
                  Only the class&apos;s teacher and the school can open the
                  files.
                </p>
              ))}
            {isOwn && item.hand_in !== "none" && (
              <p className={`mt-2 ${mutedClass}`}>
                This can&apos;t be changed any more, because it was graded or
                the term has closed.
              </p>
            )}
            {!isOwn && !item.submitted && item.hand_in !== "none" && (
              <p className={mutedClass}>
                Students hand work in from their own account.
              </p>
            )}
          </>
        )}
      </Card>
    </>
  );
}

export default function AssignmentPage({ params }: Params) {
  return (
    <StudentTab
      params={params}
      tab="classes"
      render={(id, user) => (
        <Assignment studentId={id} user={user} params={params} />
      )}
    />
  );
}
