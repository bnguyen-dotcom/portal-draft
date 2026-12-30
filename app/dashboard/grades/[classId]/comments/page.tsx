import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can, requireUser } from "../../../../lib/session";
import { NoAccess } from "../../../allowed";
import { loadClass, loadComments, termState } from "../../data";
import {
  BackLink,
  describeClass,
  failed,
  LoadError,
  TermNote,
} from "../../parts";
import { isTerm, termLabels } from "../../rules";
import { mutedClass } from "../../styles";
import CommentsForm from "./comments-form";

export const metadata: Metadata = {
  title: "Comments | Portal",
};

async function Comments({
  params,
  searchParams,
}: PageProps<"/dashboard/grades/[classId]/comments">) {
  const user = await requireUser();
  if (!can(user, "grades")) return <NoAccess />;

  const [{ classId }, { term }] = await Promise.all([params, searchParams]);
  if (!isTerm(term)) notFound();
  const item = await loadClass(user, classId).catch(failed);
  if (item === undefined) return <LoadError />;
  if (item === null) notFound();
  const students = await loadComments(user, classId, term).catch(failed);
  if (!students) return <LoadError />;

  return (
    <>
      <BackLink
        href={`/dashboard/grades/${classId}?term=${term}`}
        label={item.course_name}
      />
      <h1 className="text-3xl font-semibold tracking-tight">
        {termLabels[term]} comments
      </h1>
      <p className={`mt-1 mb-6 ${mutedClass}`}>
        {item.course_name} · {describeClass(item)}
      </p>
      <TermNote item={item} term={term} />
      <CommentsForm
        key={term}
        classId={classId}
        term={term}
        scale={item.scale}
        canEdit={item.canEnter && termState(item, term) === "open"}
        students={students}
      />
    </>
  );
}

export default function CommentsPage(
  props: PageProps<"/dashboard/grades/[classId]/comments">,
) {
  return (
    <Suspense fallback={<p>Loading…</p>}>
      <Comments {...props} />
    </Suspense>
  );
}
