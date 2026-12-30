import Link from "next/link";
import { periodFor, type SchoolClass, termState } from "./data";
import { type GradeTerm, termLabels } from "./rules";
import { boxClass } from "./styles";

export const BackLink = ({ href, label }: { href: string; label: string }) => (
  <Link
    href={href}
    className="mb-6 inline-block text-sm font-medium hover:underline"
  >
    ← {label}
  </Link>
);

export const LoadError = () => (
  <p role="alert" className="text-red-600 dark:text-red-400">
    Couldn&apos;t load grades. Please try again later.
  </p>
);

/** Reports a failed load and returns undefined, so the page can say so. */
export const failed = (error: Error) => {
  console.error("Loading grades failed:", error.message);
  return undefined;
};

export const describeClass = (item: SchoolClass) =>
  [
    item.period !== null && `Period ${item.period}`,
    item.teacher,
    item.school_name,
    item.school_year,
  ]
    .filter(Boolean)
    .join(" · ");

/** Says whether a term's grades can be entered, and until when. */
export function TermNote({ item, term }: { item: SchoolClass; term: GradeTerm }) {
  const state = termState(item, term);
  const period = periodFor(item, term);
  const label = termLabels[term];
  let note;
  if (!item.is_current) {
    note = "This is a past year, so its grades are closed.";
  } else if (state === "unset") {
    note =
      "Grades can't be entered until an admin sets this year's grading periods.";
  } else if (state === "upcoming") {
    note = `${label} grades open on ${period?.from_day}.`;
    if (item.canEnter && term !== "final") {
      note += " You can add assignments now, and students will see them.";
    }
  } else if (state === "open") {
    note = item.canEnter
      ? `You can change ${label.toLowerCase()} grades until the end of ${period?.closes_on}.`
      : `${label} grades are open to the teacher until ${period?.closes_on}.`;
  } else {
    note = `${label} grades closed on ${period?.closes_on}. The school office can still correct one, with a reason.`;
  }
  return <p className={`mb-6 px-4 py-3 text-sm ${boxClass}`}>{note}</p>;
}
