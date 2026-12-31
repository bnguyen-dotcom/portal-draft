import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { logAccess } from "../../../../../lib/access";
import { can, requireUser } from "../../../../../lib/session";
import { NoAccess } from "../../../../allowed";
import DataList from "../../../../lists/data-list";
import Card from "../../../../students/[id]/card";
import { formatGrade } from "../../../../students/[id]/grades";
import { loadClass, loadStudentGrades } from "../../../data";
import { BackLink, describeClass, failed, LoadError } from "../../../parts";
import {
  calculateGrade,
  formatScore,
  scoreNumber,
  scoreStatus,
  gradeTerms,
  termLabels,
} from "../../../rules";
import { linkClass, mutedClass } from "../../../styles";
import CorrectCommentForm from "./correct-comment-form";
import CorrectForm from "./correct-form";

export const metadata: Metadata = {
  title: "Student grades | Portal",
};

async function StudentGrades({
  params,
}: Pick<
  PageProps<"/dashboard/grades/[classId]/students/[studentId]">,
  "params"
>) {
  const user = await requireUser();
  if (!can(user, "grades")) return <NoAccess />;

  const { classId, studentId } = await params;
  const item = await loadClass(user, classId).catch(failed);
  if (item === undefined) return <LoadError />;
  if (item === null) notFound();
  const data = await loadStudentGrades(user, classId, studentId).catch(failed);
  if (data === undefined) return <LoadError />;
  if (data === null) notFound();
  await logAccess(user, "Viewed grades", {
    studentId,
    detail: `${item.course_name}, ${item.school_year}`,
  });

  const { student, work, changes } = data;
  return (
    <>
      <BackLink
        href={`/dashboard/grades/${classId}`}
        label={item.course_name}
      />
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {student.name}
      </h1>
      <p className={`mt-1 ${mutedClass}`}>
        {item.course_name} · {describeClass(item)}
      </p>
      <p className="mt-2 text-sm">
        <Link
          href={`/dashboard/students/${studentId}/grades`}
          className={linkClass}
        >
          Open student record
        </Link>
      </p>

      <Card title="Grades">
        <dl className="flex flex-wrap gap-x-12 gap-y-4">
          {gradeTerms.map((term) => {
            const calculated =
              term !== "final" &&
              calculateGrade(
                item.scale,
                work.filter((one) => one.term === term),
              );
            return (
              <div key={term}>
                <dt className={mutedClass}>{termLabels[term]}</dt>
                <dd className="text-lg font-semibold">
                  {formatGrade(student[term], item.scale)}
                </dd>
                {typeof calculated === "number" && (
                  <dd className={mutedClass}>
                    Calculated: {formatGrade(calculated, item.scale)}
                  </dd>
                )}
              </div>
            );
          })}
        </dl>
        {(
          [
            ["Fall", student.fall_comment],
            ["Spring", student.spring_comment],
          ] as const
        ).map(
          ([label, comment]) =>
            comment && (
              <p key={label} className="mt-4 text-sm break-words">
                <span className="font-medium">{label} comment:</span> {comment}
              </p>
            ),
        )}
      </Card>

      {can(user, "correct_grades") && (
        <Card title="Correct a grade">
          <CorrectForm
            classId={classId}
            studentId={studentId}
            scale={item.scale}
            current={{
              fall: student.fall,
              spring: student.spring,
              final: student.final,
            }}
          />
        </Card>
      )}

      {can(user, "correct_grades") && (
        <Card title="Correct a comment">
          <CorrectCommentForm
            classId={classId}
            studentId={studentId}
            current={{
              fall: student.fall_comment,
              spring: student.spring_comment,
            }}
          />
        </Card>
      )}

      <Card title="Assignments">
        {work.length === 0 ? (
          <p>No assignments.</p>
        ) : (
          <DataList
            className="divide-y divide-zinc-100 text-sm dark:divide-zinc-900"
            itemClassName="flex justify-between gap-4 py-2"
            columns={[
              { key: "title", label: "Assignment" },
              { key: "term", label: "Term", pick: true },
              { key: "due", label: "Due", type: "date" },
              { key: "score", label: "Score", type: "number" },
              { key: "status", label: "Status", pick: true },
            ]}
            rows={work.map((one) => ({
              id: one.assignment_id,
              values: [
                one.title,
                termLabels[one.term],
                one.due_on,
                scoreNumber(one.score),
                scoreStatus(one.score),
              ],
              item: (
                <>
                  <span className="min-w-0 break-words">
                    {one.title}
                    <span className={`block ${mutedClass}`}>
                      {termLabels[one.term]} · Due {one.due_on}
                    </span>
                  </span>
                  <span
                    className={`shrink-0 ${one.score === "missing" ? "font-medium text-red-600 dark:text-red-400" : ""}`}
                  >
                    {formatScore(one.score, item.scale, one.points)}
                  </span>
                </>
              ),
            }))}
          />
        )}
      </Card>

      <Card title="Change history">
        {changes.length === 0 ? (
          <p>Nothing has been changed yet.</p>
        ) : (
          <DataList
            className="divide-y divide-zinc-100 text-sm dark:divide-zinc-900"
            itemClassName="py-2 break-words"
            columns={[
              { key: "item", label: "What", pick: true },
              { key: "by", label: "Changed by", pick: true },
              { key: "date", label: "Date", type: "date" },
              { key: "reason", label: "Reason" },
            ]}
            rows={changes.map((change) => ({
              id: change.change_id,
              values: [
                change.item,
                change.changed_by,
                change.changed_on,
                change.reason,
              ],
              item: (
                <>
                  <span className="font-medium">{change.item}</span>:{" "}
                  {change.old_value ?? "none"} → {change.new_value ?? "none"}
                  {change.reason && (
                    <span className="block">Reason: {change.reason}</span>
                  )}
                  <span className={`block ${mutedClass}`}>
                    {change.changed_by} · {change.changed_at}
                  </span>
                </>
              ),
            }))}
          />
        )}
      </Card>
    </>
  );
}

export default function StudentGradesPage({
  params,
}: PageProps<"/dashboard/grades/[classId]/students/[studentId]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <StudentGrades params={params} />
    </Suspense>
  );
}
