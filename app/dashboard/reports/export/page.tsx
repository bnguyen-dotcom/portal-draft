import type { Metadata } from "next";
import { Suspense } from "react";
import { requireUser } from "../../../lib/session";
import { NoAccess, setupMessage } from "../../allowed";
import { BackLink } from "../../grades/parts";
import { categories, type Category, reportOf, starters } from "../catalog";
import {
  allowedReports,
  canSeeReports,
  loadChoices,
  settle,
  whoIsIn,
} from "../data";
import { describeOptions, readOptions } from "../options";
import { loadSaved, suggested, usualStarter } from "../saved";
import ExportForm, { type Section } from "./export-form";

export const metadata: Metadata = {
  title: "Export reports | Portal",
};

async function ExportReports({
  searchParams,
}: Pick<PageProps<"/dashboard/reports/export">, "searchParams">) {
  const user = await requireUser();
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;
  if (!canSeeReports(user)) return <NoAccess />;

  const [requested, saved, choices] = await Promise.all([
    searchParams,
    loadSaved(user),
    loadChoices(user),
  ]).catch((error: Error) => {
    console.error("Loading reports failed:", error.message);
    return [];
  });
  if (!requested || saved === undefined || !choices) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load your reports. Please try again later.
      </p>
    );
  }
  const cards = saved ?? suggested(user, starters[usualStarter(user)].reports);
  const allowed = Map.groupBy(
    allowedReports(user),
    (id) => reportOf(id).category,
  );
  const sections: Section[] = [
    {
      title: "Your dashboard",
      hint: "With the choices you made for each one.",
      items: cards.map(({ id, report, title, options }) => {
        const settled = settle(
          user,
          report,
          readOptions(report, options),
          choices,
        );
        return {
          // A suggested report isn't saved, and has the usual choices.
          value: id ? `card:${id}` : `report:${report}`,
          title,
          detail: describeOptions(
            report,
            settled,
            whoIsIn(user, settled, choices),
          ),
        };
      }),
    },
    ...(Object.keys(categories) as Category[]).flatMap((category) => {
      const ids = allowed.get(category);
      return ids
        ? [
            {
              title: categories[category],
              items: ids.map((id) => ({
                value: `report:${id}`,
                title: reportOf(id).title,
                detail: reportOf(id).question,
              })),
            },
          ]
        : [];
    }),
  ].filter(({ items }) => items.length > 0);
  const first = [requested.choose ?? []].flat();
  return <ExportForm sections={sections} first={first} />;
}

export default function ExportPage({
  searchParams,
}: PageProps<"/dashboard/reports/export">) {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <BackLink href="/dashboard/reports" label="Reports" />
        <h1 className="text-3xl font-semibold tracking-tight">Export to PDF</h1>
        <p className="mt-1 mb-6">
          Choose one report or several. They go into one PDF, each on its own
          page, with your name and the date.
        </p>
        <Suspense fallback={<p>Loading…</p>}>
          <ExportReports searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
