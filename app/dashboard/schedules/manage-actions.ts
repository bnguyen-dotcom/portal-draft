"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { logAccess, visibleSchools } from "../../lib/access";
import { query } from "../../lib/db";
import { today } from "../../lib/school-calendar";
import { getUser, type User } from "../../lib/session";
import { isUuid } from "../../lib/uuid";
import { addDays, weekdayOf } from "../calendar/days";
import type { SaveState } from "../grades/actions";
import { isId } from "../grades/data";
import { canChangeDays, canManageSchedule } from "./access";
import { THIS_YEAR } from "./data";

const failed = (message: string): SaveState => ({ message, isError: true });
const NOT_ALLOWED = "You can't change this school.";
const CHANGED = "Someone else changed this. Reload the page and try again.";

function done(message: string): SaveState {
  revalidatePath("/dashboard", "layout");
  return { message, isError: false };
}

// Actions can be called directly, so each one checks who is calling.
async function requireSignedIn() {
  const user = await getUser();
  if (!user) redirect("/");
  return user;
}

async function canManage(user: User, schoolId: unknown) {
  if (typeof schoolId !== "string") return false;
  if (!canManageSchedule(user)) return false;
  const params: unknown[] = [schoolId];
  const { rows } = await query(
    `SELECT 1 FROM public.schools s WHERE s.school_id = $1
       AND ${visibleSchools(user, "s.school_id", params)}`,
    params,
  );
  return rows.length > 0;
}

/** Runs a save, turning a problem into a message. */
async function save<State extends SaveState>(
  name: string,
  run: () => Promise<State>,
): Promise<State | SaveState> {
  try {
    return await run();
  } catch (error) {
    const { code, constraint } = error as {
      code?: string;
      constraint?: string;
    };
    // Someone else took the same teacher or room at the same moment.
    if (code === "23505") {
      return failed(
        constraint === "classes_room_idx" ? ROOM_TAKEN : TEACHER_TAKEN,
      );
    }
    console.error(`${name} failed:`, code ?? "no error code");
    return failed("Couldn't save. Please try again.");
  }
}
const ROOM_TAKEN = "Another class already uses that room then.";
const TEACHER_TAKEN = "That teacher already has a class then.";

const read = (formData: FormData, name: string) =>
  String(formData.get(name) ?? "")
    .replace(/\s+/g, " ")
    .trim();

/** Reads where and when a class meets, or says what's wrong with it. */
function readPlace(formData: FormData) {
  const teacher = read(formData, "teacher");
  const room = read(formData, "room");
  if (!isUuid(teacher)) return { problem: "Choose a teacher." };
  if (room.length > 20) return { problem: "Rooms can be up to 20 characters." };
  return { teacher, room: room || null };
}
const readPeriod = (formData: FormData) => {
  const period = Number(read(formData, "period"));
  return Number.isInteger(period) && period >= 1 && period <= 12
    ? period
    : null;
};

type Checks = {
  exists: boolean;
  is_fresh: boolean;
  teacher_ok: boolean;
  teacher_free: boolean;
  room_free: boolean;
  clashes: number;
};

function findProblem(checks: Partial<Checks> | undefined) {
  if (!checks || checks.exists === false) return "That class isn't here.";
  if (checks.is_fresh === false) return CHANGED;
  if (checks.teacher_ok === false) return "Choose a teacher at this school.";
  if (checks.teacher_free === false) return TEACHER_TAKEN;
  if (checks.room_free === false) return ROOM_TAKEN;
  if (checks.clashes) {
    return checks.clashes === 1
      ? "One of its students already has a class in that period."
      : `${checks.clashes} of its students already have a class in that period.`;
  }
  return null;
}

/*
 * SQL that's true if a teacher or room has nothing else at that time. Classes
 * without a period last all day. `except` is a condition for rows to ignore.
 */
const freeTeacher = (teacher: string, period: string, except = "FALSE") =>
  `NOT EXISTS (SELECT 1 FROM public.classes x
    WHERE x.teacher_id = ${teacher} AND x.school_year = ${THIS_YEAR}
      AND (x.period = ${period} OR x.period IS NULL) AND NOT (${except}))`;
const freeRoom = (room: string, period: string, except = "FALSE") =>
  `NOT EXISTS (SELECT 1 FROM public.classes x
    WHERE x.school_id = $1::text AND x.school_year = ${THIS_YEAR}
      AND lower(x.room) = lower(${room})
      AND (x.period = ${period} OR x.period IS NULL) AND NOT (${except}))`;

/** Adds a middle or high school class for this year. */
export async function addClass(
  schoolId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const course = read(formData, "course");
  const place = readPlace(formData);
  const period = readPeriod(formData);
  if (!course || course.length > 60) {
    return failed("Enter a class name, up to 60 characters.");
  }
  if (place.problem) return failed(place.problem);
  if (!period) return failed("Choose a period.");
  return save("Adding a class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query<Partial<Checks>>(
      `WITH checked AS MATERIALIZED (
         SELECT EXISTS (
             SELECT 1 FROM public.schools WHERE school_id = $1::text
               AND highest_grade ~ '^([6-9]|1[0-2])$'
           ) AS exists,
           EXISTS (
             SELECT 1 FROM public.teachers WHERE teacher_id = $3::uuid
               AND school_id = $1::text AND is_active
           ) AS teacher_ok,
           ${freeTeacher("$3::uuid", "$4::smallint")} AS teacher_free,
           ${freeRoom("$5::text", "$4::smallint")} AS room_free
       ), added AS (
         INSERT INTO public.classes (school_id, teacher_id, school_year,
           course_name, period, room, grading_scale, credits)
         SELECT $1::text, $3::uuid, ${THIS_YEAR},
           -- Transcripts match classes by name, so keep the usual spelling.
           coalesce((SELECT k.course_name FROM public.courses k
             WHERE k.district_id = s.district_id
               AND lower(k.course_name) = lower($2::text) LIMIT 1), $2::text),
           $4::smallint, $5::text, 'percent',
           CASE WHEN s.lowest_grade ~ '^(9|1[0-2])$' THEN 1.0 END
         FROM checked, public.schools s
         WHERE s.school_id = $1::text
           AND exists AND teacher_ok AND teacher_free AND room_free
       )
       SELECT * FROM checked`,
      [schoolId, course, place.teacher, period, place.room],
    );
    const problem = findProblem(rows[0]);
    if (problem) return failed(problem);
    await logAccess(user, "Added class", {
      detail: `${course}, period ${period}, room ${place.room ?? "none"}, teacher ${place.teacher} at school ${schoolId}`,
    });
    return done(`Added ${course}, period ${period}.`);
  });
}

/** What the page showed, so two people can't undo each other's changes. */
export type ClassPlace = {
  teacher_id: string;
  period: number;
  room: string | null;
};

/** Changes a class's teacher, period or room. Its students stay in it. */
export async function changePlace(
  schoolId: string,
  classId: string,
  from: ClassPlace,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const place = readPlace(formData);
  const period = readPeriod(formData);
  if (!isId(String(classId)) || !isUuid(String(from?.teacher_id))) {
    return failed("That request isn't valid.");
  }
  if (place.problem) return failed(place.problem);
  if (!period) return failed("Choose a period.");
  return save("Changing a class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const self = "x.class_id = $2::bigint";
    const { rows } = await query<Partial<Checks>>(
      `WITH current AS MATERIALIZED (
         SELECT * FROM public.classes WHERE class_id = $2::bigint
           AND school_id = $1::text AND school_year = ${THIS_YEAR}
           AND period IS NOT NULL
       ), checked AS MATERIALIZED (
         SELECT EXISTS (SELECT 1 FROM current) AS exists,
           EXISTS (
             SELECT 1 FROM current WHERE teacher_id = $6::uuid
               AND period = $7::smallint AND room IS NOT DISTINCT FROM $8::text
           ) AS is_fresh,
           -- A class can keep a teacher who has since left the list.
           $3::uuid = $6::uuid OR EXISTS (
             SELECT 1 FROM public.teachers WHERE teacher_id = $3::uuid
               AND school_id = $1::text AND is_active
           ) AS teacher_ok,
           ${freeTeacher("$3::uuid", "$4::smallint", self)} AS teacher_free,
           ${freeRoom("$5::text", "$4::smallint", self)} AS room_free,
           CASE WHEN $4::smallint = $7::smallint THEN 0 ELSE (
             SELECT count(DISTINCT g.student_uuid)::int
             FROM public.student_classes g
             JOIN public.student_classes o USING (student_uuid)
             JOIN public.classes c ON c.class_id = o.class_id
             WHERE g.class_id = $2::bigint AND g.left_on IS NULL
               AND o.left_on IS NULL AND c.class_id <> g.class_id
               AND c.school_year = ${THIS_YEAR} AND c.period = $4::smallint
           ) END AS clashes
       ), changed AS (
         UPDATE public.classes c SET teacher_id = $3::uuid,
           period = $4::smallint, room = $5::text
         FROM checked k
         WHERE c.class_id = $2::bigint AND k.exists AND k.is_fresh
           AND k.teacher_ok AND k.teacher_free AND k.room_free
           AND k.clashes = 0
       )
       SELECT * FROM checked`,
      [
        schoolId,
        classId,
        place.teacher,
        period,
        place.room,
        from.teacher_id,
        from.period,
        from.room,
      ],
    );
    const problem = findProblem(rows[0]);
    if (problem) return failed(problem);
    await logAccess(user, "Changed class", {
      detail: `Class ${classId}: teacher ${from.teacher_id} to ${place.teacher}, period ${from.period} to ${period}, room ${from.room ?? "none"} to ${place.room ?? "none"}`,
    });
    return done("Saved.");
  });
}

/** Removes a class nobody has ever been in, such as one added by mistake. */
export async function removeClass(
  schoolId: string,
  classId: string,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isId(String(classId))) return failed("That request isn't valid.");
  return save("Removing a class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query<{ course_name: string; period: number }>(
      `DELETE FROM public.classes c
       WHERE c.class_id = $2::bigint AND c.school_id = $1::text
         AND c.school_year = ${THIS_YEAR} AND c.period IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.student_classes g
           WHERE g.class_id = c.class_id)
         AND NOT EXISTS (SELECT 1 FROM public.assignments a
           WHERE a.class_id = c.class_id)
         AND NOT EXISTS (SELECT 1 FROM public.class_moves m
           WHERE c.class_id IN (m.from_class_id, m.to_class_id))
       RETURNING course_name, period`,
      [schoolId, classId],
    );
    if (rows.length === 0) {
      return failed("Only classes nobody has been in can be removed.");
    }
    const [{ course_name, period }] = rows;
    await logAccess(user, "Removed class", {
      detail: `${course_name}, period ${period} at school ${schoolId}`,
    });
    return done(`Removed ${course_name}, period ${period}.`);
  });
}

/** Gives an elementary class another teacher or room, for every subject. */
export async function changeHomeroom(
  schoolId: string,
  teacherId: string,
  fromRoom: string | null,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const place = readPlace(formData);
  if (!isUuid(String(teacherId))) return failed("That request isn't valid.");
  if (place.problem) return failed(place.problem);
  return save("Changing an elementary class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query<Partial<Checks>>(
      `WITH current AS MATERIALIZED (
         SELECT * FROM public.classes WHERE teacher_id = $2::uuid
           AND school_id = $1::text AND school_year = ${THIS_YEAR}
           AND period IS NULL
       ), checked AS MATERIALIZED (
         SELECT EXISTS (SELECT 1 FROM current) AS exists,
           NOT EXISTS (
             SELECT 1 FROM current WHERE room IS DISTINCT FROM $5::text
           ) AS is_fresh,
           $3::uuid = $2::uuid OR EXISTS (
             SELECT 1 FROM public.teachers WHERE teacher_id = $3::uuid
               AND school_id = $1::text AND is_active
           ) AS teacher_ok,
           $3::uuid = $2::uuid OR NOT EXISTS (
             SELECT 1 FROM public.classes WHERE teacher_id = $3::uuid
               AND school_year = ${THIS_YEAR}
           ) AS teacher_free,
           NOT EXISTS (
             SELECT 1 FROM public.classes WHERE school_id = $1::text
               AND school_year = ${THIS_YEAR} AND teacher_id <> $2::uuid
               AND lower(room) = lower($4::text)
           ) AS room_free
       ), changed AS (
         UPDATE public.classes c SET teacher_id = $3::uuid, room = $4::text
         FROM checked k
         WHERE c.class_id IN (SELECT class_id FROM current) AND k.exists
           AND k.is_fresh AND k.teacher_ok AND k.teacher_free AND k.room_free
       )
       SELECT * FROM checked`,
      [schoolId, teacherId, place.teacher, place.room, fromRoom],
    );
    const problem = findProblem(rows[0]);
    if (problem) return failed(problem);
    await logAccess(user, "Changed class", {
      detail: `Elementary class at school ${schoolId}: teacher ${teacherId} to ${place.teacher}, room ${fromRoom ?? "none"} to ${place.room ?? "none"}`,
    });
    return done("Saved.");
  });
}

/** Adds an elementary class: one teacher, with every subject. */
export async function addHomeroom(
  schoolId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const place = readPlace(formData);
  if (place.problem) return failed(place.problem);
  return save("Adding an elementary class", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query<Partial<Checks>>(
      `WITH subjects AS MATERIALIZED (
         -- The subjects this district's other elementary teachers have.
         SELECT c.course_name, min(c.class_id) AS place
         FROM public.classes c JOIN public.schools s USING (school_id)
         WHERE c.school_year = ${THIS_YEAR} AND c.period IS NULL
           AND s.district_id = (
             SELECT district_id FROM public.schools WHERE school_id = $1::text)
         GROUP BY c.course_name
       ), checked AS MATERIALIZED (
         SELECT EXISTS (
             SELECT 1 FROM public.schools WHERE school_id = $1::text
               AND coalesce(lowest_grade, 'K') !~ '^([6-9]|1[0-2])$'
           ) AND EXISTS (SELECT 1 FROM subjects) AS exists,
           EXISTS (
             SELECT 1 FROM public.teachers WHERE teacher_id = $2::uuid
               AND school_id = $1::text AND is_active
           ) AS teacher_ok,
           NOT EXISTS (
             SELECT 1 FROM public.classes WHERE teacher_id = $2::uuid
               AND school_year = ${THIS_YEAR}
           ) AS teacher_free,
           NOT EXISTS (
             SELECT 1 FROM public.classes WHERE school_id = $1::text
               AND school_year = ${THIS_YEAR} AND lower(room) = lower($3::text)
           ) AS room_free
       ), added AS (
         INSERT INTO public.classes (school_id, teacher_id, school_year,
           course_name, room, grading_scale)
         SELECT $1::text, $2::uuid, ${THIS_YEAR}, course_name, $3::text, '1-4'
         FROM subjects, checked k
         WHERE k.exists AND teacher_ok AND teacher_free AND room_free
         ORDER BY place
       )
       SELECT * FROM checked`,
      [schoolId, place.teacher, place.room],
    );
    const problem = findProblem(rows[0]);
    if (problem) return failed(problem);
    await logAccess(user, "Added class", {
      detail: `Elementary class, room ${place.room ?? "none"}, teacher ${place.teacher} at school ${schoolId}`,
    });
    return done("Added. Now choose its students under Schedules.");
  });
}

export async function addTeacher(
  schoolId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const first = read(formData, "first");
  const last = read(formData, "last");
  const department = read(formData, "department");
  if (!first || !last || !department) {
    return failed("Enter a first name, last name and department.");
  }
  if ([first, last, department].some((text) => text.length > 60)) {
    return failed("Each can be up to 60 characters.");
  }
  return save("Adding a teacher", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rows } = await query(
      `INSERT INTO public.teachers (district_id, school_id, first_name,
         last_name, department)
       SELECT s.district_id, s.school_id, $2, $3, $4 FROM public.schools s
       WHERE s.school_id = $1 AND NOT EXISTS (
         SELECT 1 FROM public.teachers t WHERE t.school_id = $1
           AND t.is_active AND lower(t.first_name) = lower($2)
           AND lower(t.last_name) = lower($3))
       RETURNING teacher_id`,
      [schoolId, first, last, department],
    );
    if (rows.length === 0) {
      return failed("This school already has a teacher with that name.");
    }
    await logAccess(user, "Added teacher", {
      detail: `${first} ${last}, ${department} at school ${schoolId}`,
    });
    return done(`Added ${first} ${last}.`);
  });
}

const isDay = (day: string) =>
  /^20\d\d-\d\d-\d\d$/.test(day) &&
  !Number.isNaN(Date.parse(`${day}T00:00:00Z`)) &&
  addDays(day, 0) === day;

/** Adds an event for one school, or for all of them if `school` is "all". */
export async function addEvent(
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  const school = read(formData, "school");
  const title = read(formData, "title");
  const from = read(formData, "from");
  const to = read(formData, "to") || from;
  const time = read(formData, "time");
  if (!school) return failed("Choose a school.");
  if (!title || title.length > 80) {
    return failed("Enter a name, up to 80 characters.");
  }
  if (!isDay(from) || !isDay(to)) return failed("Choose a date.");
  if (to < from) return failed("It can't end before it starts.");
  if (to > addDays(from, 60)) return failed("Events can last up to 60 days.");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    return failed("That time isn't valid.");
  }
  return save("Adding an event", async () => {
    const forAll = school === "all";
    const isAllowed = forAll
      ? canManageSchedule(user) && user.scope.type === "all"
      : await canManage(user, school);
    if (!isAllowed) return failed(NOT_ALLOWED);
    const { rows } = await query(
      `INSERT INTO public.school_events (district_id, school_id, title,
         starts_on, ends_on, starts_at, created_by)
       SELECT p.district_id, p.school_id, $2::text, $3::date, $4::date,
         $5::time, $6::text
       FROM (
         SELECT district_id, school_id FROM public.schools
         WHERE school_id = $1::text
         UNION ALL
         SELECT district_id, NULL FROM public.districts WHERE $1::text IS NULL
       ) p
       WHERE NOT EXISTS (
         SELECT 1 FROM public.school_events e
         WHERE e.district_id = p.district_id
           AND e.school_id IS NOT DISTINCT FROM p.school_id
           AND lower(e.title) = lower($2::text) AND e.starts_on = $3::date)
       RETURNING event_id`,
      [forAll ? null : school, title, from, to, time || null, user.username],
    );
    if (rows.length === 0) return failed("That's already on the calendar.");
    await logAccess(user, "Added event", {
      detail: `${title}, ${from}${to === from ? "" : ` to ${to}`}, ${forAll ? "all schools" : `school ${school}`}`,
    });
    return done(`Added ${title}.`);
  });
}

export async function removeEvent(eventId: string): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isId(String(eventId))) return failed("That request isn't valid.");
  if (!canManageSchedule(user)) return failed(NOT_ALLOWED);
  return save("Removing an event", async () => {
    const params: unknown[] = [eventId, user.scope.type === "all"];
    const { rows } = await query<{ title: string; starts_on: string }>(
      `DELETE FROM public.school_events e WHERE e.event_id = $1::bigint
         AND CASE WHEN e.school_id IS NULL THEN $2::boolean
           ELSE ${visibleSchools(user, "e.school_id", params)} END
       RETURNING title, starts_on::text`,
      params,
    );
    if (rows.length === 0) return failed("You can't remove that event.");
    const [{ title, starts_on }] = rows;
    await logAccess(user, "Removed event", {
      detail: `${title}, ${starts_on}`,
    });
    return done(`Removed ${title}.`);
  });
}

/** `confirm` is what to send back if the person is sure. */
export type DaysState = (NonNullable<SaveState> & { confirm?: string }) | null;

/** School years run from July, as in "2026-2027". */
const schoolYearOf = (day: string) => {
  const year = Number(day.slice(0, 4)) - (day.slice(5, 7) < "07" ? 1 : 0);
  return `${year}-${year + 1}`;
};

/**
 * Turns a range of weekdays into days off or school days, for a district's
 * schools. Changing days that have passed changes attendance, so that has to
 * be confirmed first.
 */
export async function saveDays(
  _previous: DaysState,
  formData: FormData,
): Promise<DaysState> {
  const user = await requireSignedIn();
  const district = read(formData, "district");
  const kind = read(formData, "kind");
  const label = read(formData, "label");
  const from = read(formData, "from");
  const to = read(formData, "to") || from;
  if (!canChangeDays(user)) {
    return failed("Only district staff can change days off.");
  }
  if (kind !== "off" && kind !== "school") return failed("Choose a change.");
  if (!isDay(from) || !isDay(to)) return failed("Choose a date.");
  if (to < from) return failed("It can't end before it starts.");
  if (to > addDays(from, 366)) return failed("Choose up to a year at a time.");
  if (label.length > 60) return failed("Names can be up to 60 characters.");
  const days: { day: string; year: string }[] = [];
  for (let day = from; day <= to; day = addDays(day, 1)) {
    if (![0, 6].includes(weekdayOf(day))) {
      days.push({ day, year: schoolYearOf(day) });
    }
  }
  if (days.length === 0) return failed("Those are all weekend days.");

  const key = [district, kind, from, to].join("|");
  const isSure = formData.get("confirm") === key;
  return save("Changing days off", async () => {
    const { rows } = await query<{
      valid: boolean;
      changed: number;
      past: number;
      absences: number;
    }>(
      `WITH input AS MATERIALIZED (
         SELECT x.day, x.year, d.day IS NOT NULL AS is_school
         FROM jsonb_to_recordset($2::jsonb) AS x(day date, year text)
         LEFT JOIN public.school_days d
           ON d.district_id = $1::text AND d.day = x.day
       ), changing AS MATERIALIZED (
         SELECT day FROM input WHERE is_school = ($3::text = 'off')
       ), checked AS MATERIALIZED (
         SELECT *, valid AND ($5::boolean OR past = 0) AS ok FROM (SELECT
           EXISTS (SELECT 1 FROM public.districts
             WHERE district_id = $1::text)
           -- This school year or the next. Older ones are already reported.
           AND NOT EXISTS (
             SELECT 1 FROM input WHERE left(year, 4)::int
               - left(${THIS_YEAR}, 4)::int NOT IN (0, 1)) AS valid,
           (SELECT count(*)::int FROM changing) AS changed,
           (SELECT count(*)::int FROM changing WHERE day <= $6::date) AS past,
           (SELECT count(*)::int FROM public.absences a
             JOIN changing USING (day)
             JOIN public.students s ON s.id = a.student_uuid
             WHERE s.district_id = $1::text) AS absences) c
       ), removed AS (
         DELETE FROM public.school_days d USING input i, checked
         WHERE ok AND $3::text = 'off' AND d.district_id = $1::text
           AND d.day = i.day
       ), added AS (
         INSERT INTO public.school_days (district_id, day, school_year)
         SELECT $1::text, i.day, i.year FROM input i, checked
         WHERE ok AND $3::text = 'school'
         ON CONFLICT DO NOTHING
       ), named AS (
         INSERT INTO public.days_off (district_id, day, label)
         SELECT $1::text, i.day, $4::text FROM input i, checked
         WHERE ok AND $3::text = 'off' AND $4::text IS NOT NULL
         ON CONFLICT (district_id, day) DO UPDATE SET label = excluded.label
       ), unnamed AS (
         DELETE FROM public.days_off d USING input i, checked
         WHERE ok AND d.district_id = $1::text AND d.day = i.day
           AND ($3::text = 'school' OR $4::text IS NULL)
       )
       SELECT * FROM checked`,
      [district, JSON.stringify(days), kind, label || null, isSure, today()],
    );
    const [{ valid, changed, past, absences }] = rows;
    if (!valid) {
      return failed("You can change this school year and the next one.");
    }
    if (past > 0 && !isSure) {
      const count = `${past} ${past === 1 ? "of those days has" : "of those days have"} already happened.`;
      const effect =
        kind === "off"
          ? `Attendance and state reports will stop counting ${past === 1 ? "it" : "them"}${absences > 0 ? `, along with ${absences.toLocaleString("en-US")} ${absences === 1 ? "absence" : "absences"}` : ""}. Making ${past === 1 ? "it a school day" : "them school days"} again brings everything back.`
          : "Attendance and state reports will count every student as present, apart from any absences saved before.";
      return { message: `${count} ${effect}`, isError: true, confirm: key };
    }
    await logAccess(user, "Changed days off", {
      detail: `${from} to ${to}: ${kind === "off" ? `no school${label ? ` (${label})` : ""}` : "school days"}`,
    });
    if (changed === 0) {
      return done(
        kind === "off"
          ? "Saved. Those days were already off."
          : "Those were already school days.",
      );
    }
    const what = `${changed} ${changed === 1 ? "day" : "days"}`;
    return done(
      kind === "off" ? `${what} set to no school.` : `${what} set to school.`,
    );
  });
}
