import type { Metadata } from "next";
import { Suspense } from "react";
import { canSeeSchedules, visibleSchools } from "../../../lib/access";
import { query } from "../../../lib/db";
import { requireUser, type User } from "../../../lib/session";
import { NoAccess, setupMessage } from "../../allowed";
import type { Bells } from "../../calendar/days";
import { boxClass, mutedClass } from "../../grades/styles";
import { saveBells } from "../../schools/actions";
import BellsForm, { BellTimes } from "../../schools/bells-form";
import { canChangeTimes } from "../access";
import { THIS_YEAR } from "../data";
import { failed, LoadError } from "../parts";

export const metadata: Metadata = {
  title: "Class times | Portal",
};

async function loadTimes(user: User) {
  const params: unknown[] = [];
  const { rows } = await query<
    Bells & { school_id: string; school_name: string; periods: number }
  >(
    `SELECT s.school_id, s.school_name, s.bell_schedule,
       s.first_class_at::text, s.class_minutes, s.passing_minutes,
       s.lunch_minutes, s.lunch_after,
       greatest(6, (SELECT max(period) FROM public.classes c
         WHERE c.school_id = s.school_id AND c.school_year = ${THIS_YEAR})
       )::int AS periods
     FROM public.schools s
     -- Elementary classes last all day, so they have no periods.
     WHERE s.highest_grade ~ '^([6-9]|1[0-2])$'
       AND ${visibleSchools(user, "s.school_id", params)}
     ORDER BY s.school_name`,
    params,
  );
  return rows;
}

async function Times() {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;
  const schools = await loadTimes(user).catch(failed);
  if (!schools) return <LoadError />;
  if (schools.length === 0) {
    return (
      <p>Elementary classes last all day, so there are no times to set.</p>
    );
  }
  const canEdit = canChangeTimes(user);
  return (
    <>
      <p className={`mb-6 ${mutedClass}`}>
        Students, parents and teachers see these times on their calendar. With
        odd and even days, periods 1, 3 and 5 meet one school day, and 2, 4 and
        6 the next.
      </p>
      <div className="grid gap-4">
        {schools.map(({ school_id, school_name, periods, ...bells }) => (
          <section key={school_id} className={`p-5 ${boxClass}`}>
            <h2 className="mb-3 text-lg font-semibold">{school_name}</h2>
            {canEdit ? (
              <BellsForm
                save={saveBells.bind(null, school_id)}
                bells={bells}
                periods={periods}
              />
            ) : (
              <BellTimes bells={bells} periods={periods} />
            )}
          </section>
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
