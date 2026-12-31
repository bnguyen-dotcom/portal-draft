import { hasPeriods } from "../../../lib/attendance-kinds";
import { boxClass, mutedClass } from "../../grades/styles";
import { countStudents } from "../parts";
import { countPlaces, type NextYearStudent, periodsIn } from "./check";
import type { PlannedClass } from "./plan";
import { clearPlaces, placeRest } from "./place-actions";
import PlaceList, { NO_CLASS, type Slot } from "./place-list";
import { PlanButton } from "./plan-buttons";

/** Next year's students at a school, with the classes they're in. */
export default function PlaceView({
  schoolId,
  schoolName,
  classes,
  students,
}: {
  schoolId: string;
  schoolName: string;
  classes: PlannedClass[];
  students: NextYearStudent[];
}) {
  if (students.length === 0)
    return <p>No students are coming next year yet.</p>;
  if (classes.length === 0) return <p>Add classes first, under Classes.</p>;
  const counts = countPlaces(students);
  const labelOf = (item: PlannedClass) => {
    const count = counts.get(item.planned_id) ?? 0;
    return `${[
      item.course_name ?? `Grade ${item.grades.join(", ")}`,
      item.teacher ?? "No teacher yet",
    ].join(
      " · ",
    )} (${count}${item.seat_limit === null ? "" : ` of ${item.seat_limit}`})`;
  };
  const slots: Slot[] = [
    ...(students.some(({ grade }) => !hasPeriods(grade)) ? [0] : []),
    ...(students.some(({ grade }) => hasPeriods(grade))
      ? periodsIn(classes)
      : []),
  ].map((slot) => ({
    slot,
    classes: classes
      .filter((item) => (item.period ?? 0) === slot)
      .map((item) => ({ value: item.planned_id, label: labelOf(item) })),
  }));
  const byId = new Map(classes.map((item) => [item.planned_id, item]));
  const rows = students.map(({ id, name, student_id, grade, places }) => {
    const own = places.flatMap((place) => byId.get(place) ?? []);
    return {
      id,
      name,
      student_id,
      grade,
      classes: slots.map(({ slot }) => {
        if (slot > 0 !== hasPeriods(grade)) return null;
        const item = own.find((other) => (other.period ?? 0) === slot);
        if (!item) return NO_CLASS;
        return (
          item.course_name ??
          item.teacher ??
          `Grade ${item.grades.join(", ")}, no teacher yet`
        );
      }),
    };
  });
  const missing = rows.filter((row) => row.classes.includes(NO_CLASS)).length;
  const hasSome = students.some(({ places }) => places.length > 0);
  // The ones who are missing something come first.
  rows.sort(
    (a, b) =>
      Number(b.classes.includes(NO_CLASS)) -
      Number(a.classes.includes(NO_CLASS)),
  );
  return (
    <>
      <section className={`mb-6 p-5 ${boxClass}`}>
        <h2 className="mb-1 text-lg font-semibold">
          {missing > 0
            ? `${countStudents(missing)} of ${students.length} still ${missing === 1 ? "needs" : "need"} classes`
            : `All ${students.length} students have their classes`}
        </h2>
        <p className={`mb-4 max-w-2xl ${mutedClass}`}>
          The portal can fill the gaps for you. It spreads elementary students
          evenly over their grade&apos;s teachers. In middle and high school, it
          follows what students took this year after the same classes, such as
          Geometry after Algebra 1. It never goes over a class&apos;s seats or
          moves anyone you&apos;ve already placed.
        </p>
        <div className="flex flex-wrap items-start gap-3">
          {missing > 0 && (
            <PlanButton
              run={placeRest.bind(null, schoolId)}
              label="Place the rest automatically"
              busy="Finding classes…"
              isMain
            />
          )}
          {hasSome && (
            <PlanButton
              run={clearPlaces.bind(null, schoolId)}
              label="Empty every class"
              busy="Emptying…"
              confirm={`Take every student out of next year's classes at ${schoolName}? This includes the ones you placed yourself.`}
            />
          )}
        </div>
      </section>
      <PlaceList
        key={schoolId}
        schoolId={schoolId}
        students={rows}
        slots={slots}
      />
    </>
  );
}
