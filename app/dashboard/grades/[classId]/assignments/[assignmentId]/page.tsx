import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can, requireUser } from "../../../../../lib/session";
import { NoAccess } from "../../../../allowed";
import {
  canPlan,
  loadAssignment,
  loadClass,
  loadGradebook,
  periodFor,
  termState,
} from "../../../data";
import {
  BackLink,
  describeClass,
  failed,
  LoadError,
  TermNote,
} from "../../../parts";
import { boxClass, mutedClass } from "../../../styles";
import AssignmentForm from "../../assignment-form";
import DeleteAssignment from "./delete-assignment";
import ScoresForm from "./scores-form";

export const metadata: Metadata = {
  title: "Scores | Portal",
};

async function Scores({
  params,
}: Pick<
  PageProps<"/dashboard/grades/[classId]/assignments/[assignmentId]">,
  "params"
>) {
  const user = await requireUser();
  if (!can(user, "grades")) return <NoAccess />;

  const { classId, assignmentId } = await params;
  const item = await loadClass(user, classId).catch(failed);
  if (item === undefined) return <LoadError />;
  if (item === null) notFound();
  const assignment = await loadAssignment(classId, assignmentId).catch(failed);
  if (assignment === undefined) return <LoadError />;
  if (assignment === null) notFound();
  const { term } = assignment;
  const book = await loadGradebook(user, classId, term).catch(failed);
  if (!book) return <LoadError />;

  const canEdit = item.canEnter && termState(item, term) === "open";
  const period = periodFor(item, term);
  return (
    <>
      <BackLink
        href={`/dashboard/grades/${classId}?term=${term}`}
        label={item.course_name}
      />
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {assignment.title}
      </h1>
      <p className={`mt-1 mb-6 ${mutedClass}`}>
        Due {assignment.due_on} ·{" "}
        {item.scale === "percent"
          ? `${assignment.points} points`
          : "Scored 1 to 4"}{" "}
        · {describeClass(item)}
      </p>
      <TermNote item={item} term={term} />
      <ScoresForm
        assignmentId={assignmentId}
        scale={item.scale}
        points={assignment.points}
        canEdit={canEdit}
        students={book.students.map(({ id, name, scores }) => ({
          id,
          name,
          value: scores[assignmentId] ?? "",
        }))}
      />
      {canPlan(item, term) && period && (
        <details className={`mt-6 p-5 ${boxClass}`}>
          <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
            Edit or delete this assignment
          </summary>
          <AssignmentForm
            classId={classId}
            term={term}
            scale={item.scale}
            from={period.from_day}
            to={period.to_day}
            assignment={assignment}
          />
          <DeleteAssignment
            classId={classId}
            term={term}
            assignmentId={assignmentId}
          />
        </details>
      )}
    </>
  );
}

export default function ScoresPage({
  params,
}: PageProps<"/dashboard/grades/[classId]/assignments/[assignmentId]">) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Scores params={params} />
    </Suspense>
  );
}
