import type { Metadata } from "next";
import { Suspense } from "react";
import { canSeeSchedules, visibleSchools } from "../../../lib/access";
import { hasPeriods } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { requireUser, type User } from "../../../lib/session";
import { NoAccess, setupMessage } from "../../allowed";
import type { Bells } from "../../calendar/days";
import { boxClass, mutedClass } from "../../grades/styles";
import { saveBells, saveDayRows } from "../../schools/actions";
import { type BellRow, gradesBetween } from "../../schools/bell-rows";
import { BellTimes } from "../../schools/bells-form";
import PeriodTimes, { type Source } from "../../schools/period-times";
import RowTimes from "../../schools/row-times";
import RowsForm from "../../schools/rows-form";
import { canChangeTimes } from "../access";
import { THIS_YEAR } from "../data";
import { failed, LoadError } from "../parts";

export const metadata: Metadata = {
  title: "Class times | Portal",
};

async function loadTimes(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<
    Bells & {
      school_id: string;
      school_name: string;
      lowest_grade: string | null;
      highest_grade: string | null;
      periods: number;
      bell_source: Source;
      period_rows: BellRow[];
      day_rows: BellRow[];
    }
  >(
    `SELECT s.school_id, s.school_name, s.bell_schedule,
       s.first_class_at::text, s.class_minutes, s.passing_minutes,
       s.lunch_minutes, s.lunch_after, s.lowest_grade, s.highest_grade,
       s.bell_source, s.period_rows, s.day_rows,
       greatest(6, (SELECT max(period) FROM public.classes c
         WHERE c.school_id = s.school_id AND c.school_year = ${THIS_YEAR})
       )::int AS periods
     FROM public.schools s
     WHERE ${visibleSchools(user, "s.school_id", params)}
     ORDER BY s.school_name`,
    params,
  );
  return rows;
}

const gradeRange = (grades: string[]) =>
  grades.length === 1
    ? `Grade ${grades[0]}`
    : `Grades ${grades[0]}–${grades.at(-1)}`;

function SchoolTimes({
  school,
  canEdit,
}: {
  school: Awaited<ReturnType<typeof loadTimes>>[number];
  canEdit: boolean;
}) {
  const { school_id, periods, bell_source, period_rows, day_rows } = school;
  const grades = gradesBetween(school.lowest_grade, school.highest_grade);
  const withPeriods = grades.filter(hasPeriods);
  const elementary = grades.filter((grade) => !hasPeriods(grade));
  const hasBoth = withPeriods.length > 0 && elementary.length > 0;
  return (
    <section className={`p-5 ${boxClass}`}>
      <h2 className="mb-3 text-lg font-semibold">{school.school_name}</h2>
      {elementary.length > 0 && (
        <div className={hasBoth ? "mb-8" : ""}>
          {hasBoth && (
            <h3 className="mb-3 font-semibold">{gradeRange(elementary)}</h3>
          )}
          {canEdit ? (
            <RowsForm
              save={saveDayRows.bind(null, school_id)}
              saved={day_rows}
              grades={elementary}
            />
          ) : day_rows.length > 0 ? (
            <RowTimes rows={day_rows} />
          ) : (
            <p className={mutedClass}>No times yet.</p>
          )}
        </div>
      )}
      {withPeriods.length > 0 && (
        <>
          {hasBoth && (
            <h3 className="mb-3 font-semibold">{gradeRange(withPeriods)}</h3>
          )}
          {canEdit ? (
            <PeriodTimes
              save={saveBells.bind(null, school_id)}
              bells={{
                bell_schedule: school.bell_schedule,
                first_class_at: school.first_class_at,
                class_minutes: school.class_minutes,
                passing_minutes: school.passing_minutes,
                lunch_minutes: school.lunch_minutes,
                lunch_after: school.lunch_after,
              }}
              periods={periods}
              source={bell_source}
              rows={period_rows}
              grades={withPeriods}
            />
          ) : bell_source === "rows" ? (
            <RowTimes rows={period_rows} schedule={school.bell_schedule} />
          ) : (
            <BellTimes bells={school} periods={periods} />
          )}
        </>
      )}
    </section>
  );
}

async function Times() {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;
  const schools = await loadTimes(user).catch(failed);
  if (!schools) return <LoadError />;
  if (schools.length === 0) {
    return <p>There are no schools yet.</p>;
  }
  const canEdit = canChangeTimes(user);
  return (
    <>
      <p className={`mb-6 ${mutedClass}`}>
        Students, parents and teachers see these times on their calendar. With
        odd and even days, periods 1, 3 and 5 meet one school day, and 2, 4 and
        6 the next. Elementary grades stay with one teacher, so they have a
        daily schedule with recess and lunch instead of periods.
      </p>
      <div className="grid gap-4">
        {schools.map((school) => (
          <SchoolTimes
            key={school.school_id}
            school={school}
            canEdit={canEdit}
          />
        ))}
      </div>
    </>
  );
}

export default function TimesPage() {
  return (
    <>
      <h1 className="mb-6 text-3xl font-semibold tracking-tight">
        Class times
      </h1>
      <Suspense fallback={<p>Loading…</p>}>
        <Times />
      </Suspense>
    </>
  );
}
