import Link from "next/link";
import { boxClass, linkClass, mutedClass } from "../grades/styles";
import {
  type Choices,
  periodsOf,
  type Schedule,
  type ScheduledClass,
  scheduleHref,
  withoutClass,
} from "./data";
import { countStudents, formatRoom } from "./parts";

/** Every teacher's classes, period by period. On a phone, one at a time. */
export default function PeriodView({
  schoolId,
  schedule,
  choices,
}: {
  schoolId: string;
  schedule: Schedule;
  choices: Choices;
}) {
  const { teacher, grade } = choices;
  const periods = periodsOf(schedule);
  const current = choices.period ?? periods[0];

  const counts = new Map<string, { all: number; inGrade: number }>();
  for (const student of schedule.students) {
    for (const id of student.class_ids) {
      const count = counts.get(id) ?? { all: 0, inGrade: 0 };
      count.all++;
      if (student.grade === grade) count.inGrade++;
      counts.set(id, count);
    }
  }
  const isShown = ({ class_id }: ScheduledClass) =>
    !grade || (counts.get(class_id)?.inGrade ?? 0) > 0;
  const teachers = schedule.teachers.filter(
    ({ teacher_id }) =>
      (!teacher || teacher_id === teacher) &&
      (!grade ||
        schedule.classes.some(
          (item) => item.teacher_id === teacher_id && isShown(item),
        )),
  );
  const find = (teacherId: string, period: number) =>
    schedule.classes.find(
      (item) => item.teacher_id === teacherId && item.period === period,
    );
  const unscheduled = schedule.classes.filter(
    (item) =>
      item.period === null &&
      isShown(item) &&
      teachers.some(({ teacher_id }) => teacher_id === item.teacher_id),
  );

  const describe = ({ class_id, room }: ScheduledClass) => {
    const { all, inGrade } = counts.get(class_id) ?? { all: 0, inGrade: 0 };
    const students = grade
      ? `${inGrade} of ${all} in grade ${grade}`
      : countStudents(all);
    return [formatRoom(room), students].filter(Boolean);
  };
  const classLink = (item: ScheduledClass) => (
    <Link href={`/dashboard/schedules/${item.class_id}`} className={linkClass}>
      {item.course_name}
    </Link>
  );
  const missing = (period: number) => {
    const count = withoutClass(schedule, period, grade).length;
    if (count === 0) return <span className={mutedClass}>None</span>;
    return (
      <Link
        href={scheduleHref(schoolId, { grade, period }, "/no-class")}
        className={linkClass}
      >
        {countStudents(count)}
      </Link>
    );
  };

  if (teachers.length === 0) return <p>No classes match.</p>;
  const free = teachers.filter(({ teacher_id }) => !find(teacher_id, current));
  const cellClass = "px-3 py-3 text-left align-top";
  return (
    <>
      <div className={`hidden overflow-x-auto md:block ${boxClass}`}>
        <table className="w-full min-w-[56rem] text-sm">
          <caption className="sr-only">Classes by teacher and period</caption>
          <thead className="border-b border-zinc-200 dark:border-zinc-800">
            <tr>
              <th scope="col" className={cellClass}>
                Teacher
              </th>
              {periods.map((period) => (
                <th key={period} scope="col" className={cellClass}>
                  Period {period}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {teachers.map(({ teacher_id, name }) => (
              <tr key={teacher_id}>
                <th scope="row" className={`font-medium ${cellClass}`}>
                  {name}
                </th>
                {periods.map((period) => {
                  const item = find(teacher_id, period);
                  return (
                    <td key={period} className={cellClass}>
                      {item && isShown(item) ? (
                        <>
                          {classLink(item)}
                          {describe(item).map((line) => (
                            <span key={line} className={`block ${mutedClass}`}>
                              {line}
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className={mutedClass}>
                          {item ? "Other grades" : "Free"}
                        </span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
          {!teacher && (
            <tfoot className="border-t-2 border-zinc-200 dark:border-zinc-800">
              <tr>
                <th scope="row" className={`font-medium ${cellClass}`}>
                  Students with no class
                </th>
                {periods.map((period) => (
                  <td key={period} className={cellClass}>
                    {missing(period)}
                  </td>
                ))}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <div className="md:hidden">
        <nav aria-label="Period" className="mb-4 grid grid-cols-6 gap-1">
          {periods.map((period) => (
            <Link
              key={period}
              href={scheduleHref(schoolId, { teacher, grade, period })}
              scroll={false}
              aria-label={`Period ${period}`}
              aria-current={period === current ? "page" : undefined}
              className={`rounded-lg py-2 text-center text-sm font-medium focus-visible:outline-2 focus-visible:outline-blue-600 ${
                period === current
                  ? "bg-blue-600 text-white"
                  : "bg-white hover:bg-zinc-200 dark:bg-zinc-950 dark:hover:bg-zinc-900"
              }`}
            >
              {period}
            </Link>
          ))}
        </nav>
        <h2 className="mb-3 text-lg font-semibold">Period {current}</h2>
        <ul
          className={`divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`}
        >
          {teachers.map(({ teacher_id, name }) => {
            const item = find(teacher_id, current);
            return (
              item &&
              isShown(item) && (
                <li key={teacher_id} className="px-4 py-3">
                  {classLink(item)}
                  <span className={`block ${mutedClass}`}>
                    {[name, ...describe(item)].join(" · ")}
                  </span>
                </li>
              )
            );
          })}
          {free.length > 0 && (
            <li className="px-4 py-3 text-sm">
              <span className="font-medium">Free: </span>
              {free.map(({ name }) => name).join("; ")}
            </li>
          )}
          {!teacher && (
            <li className="px-4 py-3 text-sm">
              <span className="font-medium">Students with no class: </span>
              {missing(current)}
            </li>
          )}
        </ul>
      </div>

      {unscheduled.length > 0 && (
        <section className={`mt-6 p-5 ${boxClass}`}>
          <h2 className="mb-3 text-lg font-semibold">
            Classes without a period
          </h2>
          <ul className="space-y-2">
            {unscheduled.map((item) => (
              <li key={item.class_id}>
                {classLink(item)}{" "}
                <span className={mutedClass}>
                  {describe(item).join(" · ")}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
