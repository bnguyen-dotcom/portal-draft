import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { MAX_FILE_MB } from "../../../lib/documents";
import { today } from "../../../lib/school-calendar";
import { can, requireUser } from "../../../lib/session";
import { NoAccess } from "../../allowed";
import DataList from "../../lists/data-list";
import {
  canPlan,
  loadClass,
  loadGradebook,
  periodFor,
  termState,
} from "../data";
import { BackLink, describeClass, failed, LoadError, TermNote } from "../parts";
import {
  averageGrades,
  calculateGrade,
  gradeTerms,
  isGradeTerm,
  termLabels,
} from "../rules";
import { boxClass, linkClass, mutedClass } from "../styles";
import AssignmentForm from "./assignment-form";
import GradesForm from "./grades-form";

export const metadata: Metadata = {
  title: "Gradebook | Portal",
};

async function Gradebook({
  params,
  searchParams,
}: PageProps<"/dashboard/grades/[classId]">) {
  const user = await requireUser();
  if (!can(user, "grades")) return <NoAccess />;

  const [{ classId }, { term: requested }] = await Promise.all([
    params,
    searchParams,
  ]);
  const item = await loadClass(user, classId).catch(failed);
  if (item === undefined) return <LoadError />;
  if (item === null) notFound();

  const spring = periodFor(item, "spring");
  const term = isGradeTerm(requested)
    ? requested
    : spring && today() >= spring.from_day
      ? "spring"
      : "fall";
  const book = await loadGradebook(
    user,
    classId,
    term === "final" ? "spring" : term,
  ).catch(failed);
  if (!book) return <LoadError />;

  const { assignments, students } = book;
  const canEdit = item.canEnter && termState(item, term) === "open";
  const period = periodFor(item, term);
  const rows = students.map((student) => {
    const work = assignments.map(({ assignment_id, points }) => ({
      points,
      score: student.scores[assignment_id] ?? "",
    }));
    return {
      id: student.id,
      name: student.name,
      student_id: student.student_id,
      grade: student[term],
      calculated:
        term === "final"
          ? averageGrades(
              student.fall ?? student.earlier_fall ?? null,
              student.spring,
            )
          : calculateGrade(item.scale, work),
      missing: work.filter(({ score }) => score === "missing").length,
    };
  });

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight break-words">
        {item.course_name}
      </h1>
      <p className={`mt-1 mb-6 ${mutedClass}`}>{describeClass(item)}</p>

      <nav aria-label="Term" className="mb-6 flex gap-2">
        {gradeTerms.map((value) => (
          <Link
            key={value}
            href={`/dashboard/grades/${classId}?term=${value}`}
            aria-current={value === term ? "page" : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
              value === term
                ? "bg-blue-600 text-white"
                : "hover:bg-zinc-200 dark:hover:bg-zinc-900"
            }`}
          >
            {termLabels[value]}
          </Link>
        ))}
      </nav>
      <TermNote item={item} term={term} />

      {term !== "final" && (
        <section className={`mb-6 p-5 ${boxClass}`}>
          <h2 className="mb-3 text-lg font-semibold">Assignments</h2>
          {assignments.length === 0 ? (
            <p>No assignments yet.</p>
          ) : (
            <DataList
              key={term}
              className="divide-y divide-zinc-200 dark:divide-zinc-800"
              itemClassName="flex flex-wrap items-baseline justify-between gap-x-4 py-2"
              columns={[
                { key: "title", label: "Assignment" },
                { key: "due", label: "Due", type: "date" },
                ...(item.scale === "percent"
                  ? [
                      {
                        key: "points",
                        label: "Points",
                        type: "number" as const,
                      },
                    ]
                  : []),
                { key: "work", label: "Handed in", type: "number" },
                { key: "graded", label: "Graded", type: "number" },
              ]}
              rows={assignments.map((work) => {
                const graded = students.filter(
                  (student) => student.scores[work.assignment_id],
                ).length;
                return {
                  id: work.assignment_id,
                  values: [
                    work.title,
                    work.due_on,
                    ...(item.scale === "percent" ? [work.points] : []),
                    work.hand_in === "none" ? null : work.handed_in,
                    graded,
                  ],
                  item: (
                    <>
                      <Link
                        href={`/dashboard/grades/${classId}/assignments/${work.assignment_id}`}
                        className={`min-w-0 break-words ${linkClass}`}
                      >
                        {work.title}
                      </Link>
                      <span className={mutedClass}>
                        Due {work.due_on} ·{" "}
                        {item.scale === "percent" && `${work.points} points · `}
                        {work.hand_in !== "none" &&
                          `${work.handed_in} handed in · `}
                        {graded} of {students.length} graded
                      </span>
                    </>
                  ),
                };
              })}
            />
          )}
          {canPlan(item, term) && period && (
            <details className="mt-4">
              <summary className="cursor-pointer rounded text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
                Add an assignment
              </summary>
              <AssignmentForm
                classId={classId}
                term={term}
                scale={item.scale}
                from={period.from_day}
                to={period.to_day}
                maxMegabytes={MAX_FILE_MB}
              />
            </details>
          )}
        </section>
      )}

      {term !== "final" && (
        <p className="mb-6">
          <Link
            href={`/dashboard/grades/${classId}/comments?term=${term}`}
            className={linkClass}
          >
            {termLabels[term]} comments
          </Link>{" "}
          <span className={mutedClass}>
            {canEdit
              ? "Write a comment for each student's report card"
              : "See what the teacher wrote for report cards"}
          </span>
        </p>
      )}

      <GradesForm
        key={term}
        classId={classId}
        term={term}
        scale={item.scale}
        canEdit={canEdit}
        students={rows}
      />
    </>
  );
}

export default function GradebookPage(
  props: PageProps<"/dashboard/grades/[classId]">,
) {
  return (
    <>
      <BackLink href="/dashboard/grades" label="Classes" />
      <Suspense fallback={<p>Loading…</p>}>
        <Gradebook {...props} />
      </Suspense>
    </>
  );
}
