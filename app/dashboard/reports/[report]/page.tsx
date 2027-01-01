import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { can, requireUser, type User } from "../../../lib/session";
import { GuideProvider, GuideSwitch } from "../guide";
import { NoAccess } from "../../allowed";
import { BackLink } from "../../grades/parts";
import { mutedClass } from "../../grades/styles";
import Builder from "../builder";
import { isReportId, type ReportId, reportOf } from "../catalog";
import {
  allowedDimensions,
  canSeeReport,
  type Choices,
  loadChoices,
  runReport,
  settle,
  whoIsIn,
} from "../data";
import { describeOptions, type Options, readOptions } from "../options";
import ReportView from "../report-view";
import { loadSaved } from "../saved";

export const metadata: Metadata = {
  title: "Report | Portal",
};

async function Loaded({
  user,
  id,
  options,
  choices,
}: {
  user: User;
  id: ReportId;
  options: Options;
  choices: Choices;
}) {
  const result = await runReport(user, id, options, choices.years).catch(
    (error: Error) => {
      console.error("Loading a report failed:", error.message);
      return null;
    },
  );
  if (!result) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this report. Please try again later.
      </p>
    );
  }
  return (
    // Starts over for other choices, so it doesn't list the old students.
    <ReportView
      key={JSON.stringify(options)}
      id={id}
      options={options}
      result={result}
    />
  );
}

async function Report({
  params,
  searchParams,
}: PageProps<"/dashboard/reports/[report]">) {
  const user = await requireUser();
  const [{ report: id }, search] = await Promise.all([params, searchParams]);
  if (!isReportId(id)) notFound();
  if (!canSeeReport(user, id)) return <NoAccess />;

  const [choices, saved] = await Promise.all([
    loadChoices(user),
    search.saved ? loadSaved(user) : null,
  ]).catch(() => []);
  if (!choices) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load this report. Please try again later.
      </p>
    );
  }
  const card = saved?.find(
    (item) => item.id === search.saved && item.report === id,
  );
  const report = reportOf(id);
  const options = settle(user, id, readOptions(id, search), choices);
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">
        {card?.title ?? report.title}
      </h1>
      <p className="mt-1">{report.question}</p>
      <Builder
        id={id}
        choices={choices}
        current={options}
        by={allowedDimensions(user, report.by)}
        split={allowedDimensions(user, report.split)}
        seesPersonal={can(user, "personal")}
        savedId={card?.id ?? null}
        savedTitle={card?.title ?? report.title}
      >
        <p className={`mb-3 ${mutedClass}`}>
          {describeOptions(id, options, whoIsIn(user, options, choices))}
        </p>
        <Suspense fallback={<p className="min-h-80">Loading chart…</p>}>
          <GuideProvider saved={user.guide}>
            <Loaded user={user} id={id} options={options} choices={choices} />
            {options.kind === "line" && (
              <div className="mt-4">
                <GuideSwitch />
              </div>
            )}
          </GuideProvider>
        </Suspense>
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer rounded font-medium focus-visible:outline-2 focus-visible:outline-blue-600">
            How to read this
          </summary>
          <p className={`mt-1 ${mutedClass}`}>{report.help}</p>
        </details>
      </Builder>
    </>
  );
}

export default function ReportPage(
  props: PageProps<"/dashboard/reports/[report]">,
) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <BackLink href="/dashboard/reports" label="Reports" />
        <Suspense fallback={<p>Loading…</p>}>
          <Report {...props} />
        </Suspense>
      </div>
    </main>
  );
}
