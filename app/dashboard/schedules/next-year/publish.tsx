import { formatDay } from "../../calendar/days";
import { boxClass, mutedClass } from "../../grades/styles";
import { countStudents } from "../parts";
import { publishPlan, saveDates, switchYear } from "./place-actions";
import type { DistrictPlan, ThisYear } from "./plan";
import { DatesForm, PlanButton } from "./plan-buttons";
import { suggestDates } from "./school-year";

const long = (day: string) =>
  formatDay(day, { month: "long", day: "numeric", year: "numeric" });

const Step = ({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: React.ReactNode;
}) => (
  <li className="border-t border-zinc-200 py-4 first:border-0 first:pt-0 last:pb-0 dark:border-zinc-800">
    <h3 className="mb-1 font-semibold">
      {number}. {title}
    </h3>
    {children}
  </li>
);

/** Shows the plan to everyone, then makes it the current school year. */
export default function Publish({
  plan,
  thisYear,
  today,
  blocks,
  warnings,
}: {
  plan: DistrictPlan;
  thisYear: ThisYear;
  today: string;
  /** Students without a school or a class. */
  blocks: number;
  warnings: number;
}) {
  const id = plan.district_id;
  const suggested = suggestDates(thisYear.days);
  const over = [thisYear.days.at(-1) ?? "", thisYear.closes_on ?? ""]
    .sort()
    .at(-1)!;
  const isOver = over !== "" && today > over;
  return (
    <section className={`mt-6 p-5 ${boxClass}`}>
      <h2 className="mb-4 text-lg font-semibold">Finish {plan.school_year}</h2>
      <ol>
        <Step number={1} title="Choose the dates">
          <p className={`mb-3 ${mutedClass}`}>
            {plan.first_day
              ? "Breaks and holidays follow this year's. You can change days off in Calendar after the switch."
              : "These are this year's dates, a year later. Save them, or change them first."}
          </p>
          <DatesForm
            save={saveDates.bind(null, id)}
            first={plan.first_day ?? suggested?.first ?? ""}
            last={plan.last_day ?? suggested?.last ?? ""}
          />
        </Step>
        <Step number={2} title="Publish the classes">
          <p className={`mb-3 max-w-2xl ${mutedClass}`}>
            {plan.published_at
              ? `Published by ${plan.published_by}. Teachers and families see next year's classes, and any change you make shows right away.`
              : "Teachers and families will see next year's classes. This year doesn't change, and you can keep making changes or hide it again."}
          </p>
          {!plan.published_at && blocks > 0 && (
            <p className="mb-3 text-sm font-medium text-amber-700 dark:text-amber-400">
              {countStudents(blocks)} still {blocks === 1 ? "needs" : "need"} a
              school or a class. Open each school to fix them.
            </p>
          )}
          {plan.published_at ? (
            <PlanButton
              run={publishPlan.bind(null, id, false)}
              label="Hide it again"
              busy="Hiding…"
            />
          ) : (
            <PlanButton
              run={publishPlan.bind(null, id, true)}
              label="Publish"
              busy="Publishing…"
              isMain
              isDisabled={blocks > 0 || !plan.first_day}
              confirm={`Show ${plan.school_year} classes to teachers, students and parents?${warnings > 0 ? ` There ${warnings === 1 ? "is 1 thing" : `are ${warnings} things`} to look at under Check, but you can still publish.` : ""}`}
            />
          )}
        </Step>
        <Step number={3} title={`Switch the portal to ${plan.school_year}`}>
          <p className={`mb-3 max-w-2xl ${mutedClass}`}>
            Moves every student to their next grade and school, and makes next
            year&apos;s classes the current ones for attendance, grades and
            schedules. This year becomes history.{" "}
            {isOver
              ? "This can't be undone."
              : over &&
                `You can do this after ${long(over)}, when this year's grades have closed.`}
          </p>
          <PlanButton
            run={switchYear.bind(null, id)}
            label={`Switch to ${plan.school_year}`}
            busy="Switching…"
            isMain
            isDisabled={!isOver || !plan.published_at}
            confirm={`Switch the whole portal to ${plan.school_year}? Make sure every final grade is in first: teachers can't change this year's grades afterwards. This can't be undone.`}
          />
        </Step>
      </ol>
    </section>
  );
}
