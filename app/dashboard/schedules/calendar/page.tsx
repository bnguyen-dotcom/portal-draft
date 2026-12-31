import type { Metadata } from "next";
import { Suspense } from "react";
import { canSeeSchedules, visibleSchools } from "../../../lib/access";
import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import { requireUser, type User } from "../../../lib/session";
import { NoAccess, setupMessage } from "../../allowed";
import CalendarCard from "../../calendar/calendar-card";
import { loadCalendar } from "../../calendar/data";
import {
  createCalendar,
  formatClock,
  formatDay,
  listEvents,
} from "../../calendar/days";
import { boxClass, mutedClass } from "../../grades/styles";
import DataList from "../../lists/data-list";
import { canChangeDays, canManageSchedule } from "../access";
import { loadSchools } from "../data";
import { addEvent, removeEvent, saveDays } from "../manage-actions";
import { DaysForm, EventForm, RemoveButton } from "../manage-forms";
import { failed, LoadError } from "../parts";

export const metadata: Metadata = {
  title: "School calendar | Portal",
};

type Event = {
  event_id: string;
  title: string;
  starts_on: string;
  ends_on: string;
  starts_at: string | null;
  school_name: string | null;
};

async function loadEvents(user: User) {
  const params: unknown[] = [today()];
  const { rows } = await query<Event>(
    `WITH mine AS (
       SELECT s.school_id, s.district_id FROM public.schools s
       WHERE ${visibleSchools(user, "s.school_id", params)}
     )
     SELECT e.event_id::text, e.title, e.starts_on::text, e.ends_on::text,
       e.starts_at::text, s.school_name
     FROM public.school_events e LEFT JOIN public.schools s USING (school_id)
     WHERE e.ends_on >= $1::date
       AND (e.school_id IN (SELECT school_id FROM mine)
         OR (e.school_id IS NULL
           AND e.district_id IN (SELECT district_id FROM mine)))
     ORDER BY e.starts_on, e.starts_at NULLS FIRST, e.event_id LIMIT 200`,
    params,
  );
  return rows;
}

async function loadDistricts() {
  const { rows } = await query<{ value: string; label: string }>(
    `SELECT district_id AS value, district_name AS label
     FROM public.districts ORDER BY district_name`,
  );
  return rows;
}

const formatDays = (from: string, to: string) =>
  [from, ...(to === from ? [] : [to])]
    .map((day) =>
      formatDay(day, {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      }),
    )
    .join(" – ");

const listClass = `divide-y divide-zinc-200 dark:divide-zinc-800 ${boxClass}`;
const rowClass =
  "flex flex-wrap items-baseline justify-between gap-x-4 px-4 py-2 text-sm";

async function SchoolCalendar() {
  const user = await requireUser();
  if (!canSeeSchedules(user)) return <NoAccess />;
  const message = setupMessage(user);
  if (message) return <p>{message}</p>;

  const canEditDays = canChangeDays(user);
  const canEditEvents = canManageSchedule(user);
  const seesAll = user.scope.type === "all";
  const loaded = await Promise.all([
    loadEvents(user),
    loadSchools(user),
    canEditDays ? loadDistricts() : [],
    loadCalendar(user),
  ]).catch(failed);
  if (!loaded) return <LoadError />;
  const [events, schools, districts, data] = loaded;

  const day = today();
  const last = data.years
    .flatMap(({ days }) => days)
    .reduce((latest, item) => (item > latest ? item : latest), day);
  const daysOff = listEvents(
    createCalendar({ years: data.years, names: data.names }),
    day,
    last,
  ).filter(
    ({ kind, label }) => kind !== "holiday" || label.endsWith("(no school)"),
  );

  return (
    <>
      <CalendarCard user={user} />
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Events</h2>
        <p className={`mt-1 ${mutedClass}`}>
          Everyone at the school sees these on their calendar.
        </p>
        {canEditEvents && schools.length > 0 && (
          <div className={`mt-4 p-5 ${boxClass}`}>
            <EventForm
              save={addEvent}
              schools={[
                ...(seesAll ? [{ value: "all", label: "Every school" }] : []),
                ...schools.map(({ school_id, school_name }) => ({
                  value: school_id,
                  label: school_name,
                })),
              ]}
            />
          </div>
        )}
        {events.length === 0 ? (
          <p className="mt-4">No events are coming up.</p>
        ) : (
          <div className="mt-4">
            <DataList
              className={listClass}
              itemClassName={rowClass}
              columns={[
                { key: "event", label: "Event" },
                { key: "date", label: "Date", type: "date" },
                { key: "school", label: "School", pick: true },
              ]}
              rows={events.map((event) => ({
                id: event.event_id,
                values: [
                  event.title,
                  event.starts_on,
                  event.school_name ?? "Every school",
                ],
                item: (
                  <>
                    <span>
                      <span className="font-medium">{event.title}</span>{" "}
                      <span className={mutedClass}>
                        {[
                          formatDays(event.starts_on, event.ends_on),
                          event.starts_at && formatClock(event.starts_at),
                          event.school_name ?? "Every school",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    {canEditEvents &&
                      (event.school_name !== null || seesAll) && (
                        <RemoveButton
                          remove={removeEvent.bind(null, event.event_id)}
                          name={event.title}
                        />
                      )}
                  </>
                ),
              }))}
            />
          </div>
        )}
      </section>
      <section className="mt-10">
        <h2 className="text-xl font-semibold">Days off</h2>
        <p className={`mt-1 ${mutedClass}`}>
          {canEditDays
            ? "These are the same for every school, and attendance follows them. Weekends are always off. Where odd and even periods take turns, changing a day also changes whose turn it is afterwards."
            : "These are the same for every school. District staff set them."}
        </p>
        {canEditDays && districts.length > 0 && (
          <div className={`mt-4 p-5 ${boxClass}`}>
            <DaysForm save={saveDays} districts={districts} />
          </div>
        )}
        {daysOff.length > 0 && (
          <div className="mt-4">
            <DataList
              className={listClass}
              itemClassName={rowClass}
              columns={[
                { key: "day", label: "Day off" },
                { key: "date", label: "Date", type: "date" },
              ]}
              rows={daysOff.map(({ label, from, to }) => ({
                id: from + label,
                values: [label, from],
                item: (
                  <>
                    <span className="font-medium">{label}</span>
                    <span className={mutedClass}>{formatDays(from, to)}</span>
                  </>
                ),
              }))}
            />
          </div>
        )}
      </section>
    </>
  );
}

export default function SchoolCalendarPage() {
  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">School calendar</h1>
      <Suspense fallback={<p className="mt-6">Loading…</p>}>
        <SchoolCalendar />
      </Suspense>
    </>
  );
}
