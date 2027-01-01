import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requireUser, type User } from "../../lib/session";
import { NoAccess, setupMessage } from "../allowed";
import { boxClass, mutedClass, secondaryClass } from "../grades/styles";
import { CardMenu, Starters } from "./card-menu";
import { categories, type Category, reportOf, starters } from "./catalog";
import {
  allowedReports,
  canSeeReports,
  type Choices,
  loadChoices,
  runReport,
  settle,
  whoIsIn,
} from "./data";
import { GuideProvider, GuideSwitch } from "./guide";
import { describeOptions, optionsQuery, readOptions } from "./options";
import ReportView from "./report-view";
import { loadSaved, type SavedReport, suggested, usualStarter } from "./saved";

export const metadata: Metadata = {
  title: "Reports | Portal",
};

const failed = (error: Error) => {
  console.error("Loading a report failed:", error.message);
  return null;
};

async function CardChart({
  user,
  card,
  choices,
}: {
  user: User;
  card: SavedReport;
  choices: Choices;
}) {
  const options = settle(
    user,
    card.report,
    readOptions(card.report, card.options),
    choices,
  );
  const result = await runReport(
    user,
    card.report,
    options,
    choices.years,
  ).catch(failed);
  if (!result) {
    return (
      <p role="alert" className="text-sm text-red-600 dark:text-red-400">
        Couldn&apos;t load this report. Please try again later.
      </p>
    );
  }
  return (
    <ReportView id={card.report} options={options} result={result} isCard />
  );
}

async function Dashboard() {
  const user = await requireUser();
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;
  if (!canSeeReports(user)) return <NoAccess />;

  const [saved, choices] = await Promise.all([
    loadSaved(user),
    loadChoices(user),
  ]).catch(() => []);
  if (saved === undefined || !choices) {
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
  return (
    <GuideProvider saved={user.guide}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Reports</h1>
          <p className={`mt-1 ${mutedClass}`}>
            {saved
              ? "Your dashboard. Move, resize or remove any report."
              : "These are suggested to start with. Change anything to make it your own."}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link
            href="/dashboard/reports/export"
            className={`flex items-center ${secondaryClass}`}
          >
            Export to PDF
          </Link>
          <a
            href="#all-reports"
            className="flex h-10 items-center rounded-lg bg-blue-600 px-4 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
          >
            Add a report
          </a>
        </div>
      </div>
      <div className="mt-4">
        <GuideSwitch />
      </div>

      <ul className="mt-6 grid gap-6 lg:grid-cols-2">
        {cards.map((card, index) => {
          const options = settle(
            user,
            card.report,
            readOptions(card.report, card.options),
            choices,
          );
          const params = new URLSearchParams(
            optionsQuery(card.report, {
              ...options,
              // The newest year is the usual one, so it isn't in the address.
              year: options.year === choices.years[0] ? "" : options.year,
            }),
          );
          if (card.id) params.set("saved", card.id);
          return (
            <li
              key={card.id ?? card.report}
              className={`min-w-0 p-5 ${boxClass} ${card.isWide ? "lg:col-span-2" : ""}`}
            >
              <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <h2 className="text-lg font-semibold break-words">
                    {card.title}
                  </h2>
                  <p className={mutedClass}>
                    {describeOptions(
                      card.report,
                      options,
                      whoIsIn(user, options, choices),
                    )}
                  </p>
                </div>
                <CardMenu
                  index={index}
                  count={cards.length}
                  report={card.report}
                  title={card.title}
                  isWide={card.isWide}
                  href={`/dashboard/reports/${card.report}?${params}`}
                />
              </div>
              <Suspense
                fallback={<p className="min-h-64 text-sm">Loading chart…</p>}
              >
                <CardChart user={user} card={card} choices={choices} />
              </Suspense>
            </li>
          );
        })}
      </ul>

      <section id="all-reports" className="mt-12 scroll-mt-6">
        <h2 className="text-xl font-semibold">All reports</h2>
        <p className={`mt-1 mb-4 ${mutedClass}`}>
          Open one to change what it shows, then add it to your dashboard.
        </p>
        <div className="flex flex-col gap-6">
          {(Object.keys(categories) as Category[]).map((category) => {
            const ids = allowed.get(category);
            if (!ids) return null;
            return (
              <div key={category}>
                <h3 className="mb-2 font-semibold">{categories[category]}</h3>
                <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {ids.map((id) => (
                    <li key={id}>
                      <Link
                        href={`/dashboard/reports/${id}`}
                        className="block h-full rounded-xl border border-zinc-200 bg-white p-4 hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-600 dark:border-zinc-800 dark:bg-zinc-950 dark:hover:border-blue-400"
                      >
                        <span className="block font-medium">
                          {reportOf(id).title}
                        </span>
                        <span className={mutedClass}>
                          {reportOf(id).question}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section className={`mt-10 p-5 ${boxClass}`}>
        <h2 className="text-lg font-semibold">Start over with a set</h2>
        <p className={`mt-1 mb-4 ${mutedClass}`}>
          Replaces your dashboard with the reports that suit your work.
        </p>
        <Starters />
      </section>
    </GuideProvider>
  );
}

export default function ReportsPage() {
  return (
    <main className="flex-1 bg-zinc-100 px-4 py-12 font-sans dark:bg-black">
      <div className="mx-auto w-full max-w-page">
        <Suspense fallback={<p>Loading…</p>}>
          <Dashboard />
        </Suspense>
      </div>
    </main>
  );
}
