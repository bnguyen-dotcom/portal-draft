import { Suspense } from "react";
import type { User } from "../../lib/session";
import { boxClass } from "../grades/styles";
import Calendar from "./calendar";
import { loadCalendar } from "./data";

type Props = { user: User; studentId?: string };

async function Loaded({ user, studentId }: Props) {
  const data = await loadCalendar(user, studentId).catch((error: Error) => {
    console.error("Loading the calendar failed:", error.message);
    return null;
  });
  if (!data) {
    return (
      <p role="alert" className="text-red-600 dark:text-red-400">
        Couldn&apos;t load the calendar. Please try again later.
      </p>
    );
  }
  return <Calendar data={data} />;
}

/** Holidays, days off, a birthday and classes. Check the session first. */
export default function CalendarCard(props: Props) {
  return (
    <section aria-label="Calendar" className={`mt-6 p-5 ${boxClass}`}>
      <Suspense fallback={<p className="min-h-80">Loading calendar…</p>}>
        <Loaded {...props} />
      </Suspense>
    </section>
  );
}
