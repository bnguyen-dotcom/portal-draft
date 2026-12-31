import type { ReactNode } from "react";
import { boxClass, mutedClass } from "../../grades/styles";
import type { NextYearStudent, SchoolCheck } from "./check";
import type { PlannedClass } from "./plan";

const nameClass = (item: PlannedClass) =>
  item.course_name
    ? `${item.course_name}, period ${item.period}`
    : `Grade ${item.grades.join(", ")} classroom`;
const nameTeacher = (item: PlannedClass) =>
  `${nameClass(item)}${item.teacher ? ` (${item.teacher})` : ""}`;
const nameStudent = ({ name, grade }: NextYearStudent) =>
  `${name}, grade ${grade}`;

const students = (items: unknown[]) =>
  items.length === 1 ? "student" : "students";

/** Longer lists only show this many. */
const SHOWN = 50;

function Problem({
  title,
  fix,
  items,
  isUrgent = false,
}: {
  title: string;
  fix: ReactNode;
  items: string[];
  isUrgent?: boolean;
}) {
  if (items.length === 0) return null;
  return (
    <details className={`mb-3 p-4 ${boxClass}`}>
      <summary className="cursor-pointer font-medium">
        <span
          className={
            isUrgent
              ? "text-red-700 dark:text-red-400"
              : "text-amber-700 dark:text-amber-400"
          }
        >
          {items.length}
        </span>{" "}
        {title}
      </summary>
      <p className={`mt-2 ${mutedClass}`}>{fix}</p>
      <ul className="mt-2 list-disc pl-5 text-sm">
        {items.slice(0, SHOWN).map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      {items.length > SHOWN && (
        <p className={`mt-2 ${mutedClass}`}>And {items.length - SHOWN} more.</p>
      )}
    </details>
  );
}

/** What's left to fix in a school's plan. */
export default function CheckView({
  check,
  needs,
}: {
  check: SchoolCheck;
  /** Students finishing here who don't have a school for next year. */
  needs: string[];
}) {
  const { unplaced, wrong, missing, twice, noTeacher, over, empty } = check;
  const urgent = needs.length + unplaced.length + wrong.length;
  const others =
    missing.length +
    twice.length +
    noTeacher.length +
    over.length +
    empty.length;
  return (
    <>
      <h2 className="mb-1 text-lg font-semibold">
        {urgent > 0 ? "Fix these before publishing" : "Ready to publish"}
      </h2>
      <p className={`mb-4 ${mutedClass}`}>
        {urgent > 0
          ? "Open a line to see who or what it is."
          : "Every student has a school and at least one class."}
      </p>
      <Problem
        isUrgent
        title={`${students(needs)} without a school for next year`}
        fix="Choose their next school under Students."
        items={needs}
      />
      <Problem
        isUrgent
        title={`${students(unplaced)} without any classes`}
        fix="Place them under Placement. If there's no room, add a class or raise the seats under Classes."
        items={unplaced.map(nameStudent)}
      />
      <Problem
        isUrgent
        title={`${students(wrong)} in a classroom for another grade`}
        fix="Move them under Placement."
        items={wrong.map(
          ({ student, item }) => `${nameStudent(student)}: ${nameClass(item)}`,
        )}
      />
      {others > 0 && (
        <>
          <h2 className="mt-8 mb-1 text-lg font-semibold">Worth a look</h2>
          <p className={`mb-4 ${mutedClass}`}>
            You can publish with these. Every class needs a teacher before the
            new year starts.
          </p>
        </>
      )}
      <Problem
        title={`${students(missing)} with free periods`}
        fix="Fine if that's what you want, such as for a senior. Otherwise place them under Placement."
        items={missing.map(
          ({ student, periods }) =>
            `${nameStudent(student)}: period ${periods.join(", ")}`,
        )}
      />
      <Problem
        title={`${students(twice)} with the same class twice`}
        fix="Change one of the two under Placement."
        items={twice.map(
          ({ student, course }) => `${nameStudent(student)}: ${course}`,
        )}
      />
      <Problem
        title={
          noTeacher.length === 1
            ? "class without a teacher"
            : "classes without a teacher"
        }
        fix="Choose one under Classes."
        items={noTeacher.map(nameTeacher)}
      />
      <Problem
        title={
          over.length === 1
            ? "class over its seats"
            : "classes over their seats"
        }
        fix="Move some students, or raise the seats under Classes."
        items={over.map(
          ({ item, count }) =>
            `${nameTeacher(item)}: ${count} students, ${item.seat_limit} seats`,
        )}
      />
      <Problem
        title={
          empty.length === 1
            ? "class with no students"
            : "classes with no students"
        }
        fix="Kindergarten fills up as new students enroll. You may not need the others."
        items={empty.map(nameTeacher)}
      />
    </>
  );
}
