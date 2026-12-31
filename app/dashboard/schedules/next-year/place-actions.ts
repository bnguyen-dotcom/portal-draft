"use server";

import { logAccess } from "../../../lib/access";
import { hasPeriods } from "../../../lib/attendance-kinds";
import { query } from "../../../lib/db";
import { today } from "../../../lib/school-calendar";
import type { User } from "../../../lib/session";
import { isUuid } from "../../../lib/uuid";
import type { SaveState } from "../../grades/actions";
import { isId } from "../../grades/data";
import { isDay } from "../../lists/table-state";
import { canManageSchedule } from "../access";
import { THIS_YEAR } from "../data";
import { countStudents } from "../parts";
import {
  canManage,
  done,
  failed,
  NOT_ALLOWED,
  read,
  requireSignedIn,
  save,
} from "../save-tools";
import { autoPlace, type Path } from "./auto-place";
import { countBlocks } from "./check";
import { planStep } from "./move-up";
import {
  gradesBySchool,
  groupNextYear,
  loadChecks,
  loadDistrictSchools,
  loadDistrictStudents,
  loadPlannedClasses,
  loadThisYear,
  NEXT_YEAR,
} from "./plan";
import { planSchoolDays, schoolYearOf, splitTerms } from "./school-year";

const NOT_STARTED = "Next year's draft isn't here. Reload the page.";
const PLACE = "Chose next year's classes";

/** A school's classes and students next year, or null without a draft. */
async function loadSchoolPlan(schoolId: string) {
  const { rows } = await query<{ district_id: string }>(
    `SELECT p.district_id FROM public.year_plans p
     JOIN public.schools s USING (district_id)
     WHERE s.school_id = $1 AND p.school_year = ${NEXT_YEAR}`,
    [schoolId],
  );
  if (rows.length === 0) return null;
  const [{ district_id }] = rows;
  const [schools, everyone, classes] = await Promise.all([
    loadDistrictSchools(district_id),
    loadDistrictStudents(district_id),
    loadPlannedClasses(schoolId),
  ]);
  const students =
    groupNextYear(everyone, gradesBySchool(schools), classes).get(schoolId) ??
    [];
  return { classes, students, everyone };
}

const isList = (ids: unknown): ids is string[] =>
  Array.isArray(ids) &&
  ids.length > 0 &&
  ids.length <= 2000 &&
  ids.every((id) => isUuid(String(id)));

const NOT_HERE =
  "Some of those students don't go to this school next year. Reload the page.";

/** Puts students in a class, instead of the one they have in that period. */
export async function placeInClass(
  schoolId: string,
  ids: string[],
  plannedId: string,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isList(ids) || !isId(String(plannedId))) {
    return failed("Choose students and a class.");
  }
  return save("Choosing next year's classes", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const plan = await loadSchoolPlan(schoolId);
    if (!plan) return failed(NOT_STARTED);
    const item = plan.classes.find(
      ({ planned_id }) => planned_id === plannedId,
    );
    if (!item) return failed("That class isn't here.");
    const wanted = new Set(ids);
    const chosen = plan.students.filter(({ id }) => wanted.has(id));
    if (chosen.length !== wanted.size) return failed(NOT_HERE);
    const wrong = chosen.find(({ grade }) =>
      item.period === null ? !item.grades.includes(grade) : !hasPeriods(grade),
    );
    if (wrong) {
      return failed(
        `${wrong.name} is in grade ${wrong.grade} next year, which this class isn't for.`,
      );
    }
    const { rows } = await query<{ others: number; saved: number }>(
      `WITH class AS MATERIALIZED (
         -- Locked, so two people can't both take the last seat.
         SELECT * FROM public.planned_classes WHERE planned_id = $1::bigint
         FOR UPDATE
       ), others AS MATERIALIZED (
         SELECT count(*)::int AS count FROM public.planned_places
         WHERE planned_id = $1::bigint AND student_uuid <> ALL ($2::uuid[])
           -- Places left behind by students whose plans changed don't count.
           AND student_uuid = ANY ($4::uuid[])
       ), placed AS (
         INSERT INTO public.planned_places AS p
           (student_uuid, school_year, slot, planned_id, placed_by)
         SELECT id, c.school_year, c.slot, c.planned_id, $3::text
         FROM class c, others, unnest($2::uuid[]) AS id
         WHERE c.seat_limit IS NULL
           OR others.count + cardinality($2::uuid[]) <= c.seat_limit
         ON CONFLICT (student_uuid, school_year, slot) DO UPDATE SET
           planned_id = excluded.planned_id, placed_by = excluded.placed_by,
           placed_at = now()
         RETURNING 1
       )
       SELECT (SELECT count FROM others) AS others,
         (SELECT count(*)::int FROM placed) AS saved`,
      [
        plannedId,
        [...wanted],
        user.username,
        plan.students.map(({ id }) => id),
      ],
    );
    const [{ others, saved }] = rows;
    if (saved === 0) {
      const left = Math.max(0, (item.seat_limit ?? 0) - others);
      return failed(
        `That class has ${left} ${left === 1 ? "seat" : "seats"} left, and you chose ${countStudents(wanted.size)}. Choose fewer, or raise its seats under Classes.`,
      );
    }
    await logAccess(user, PLACE, {
      detail: `${countStudents(saved)} in ${item.course_name ? `${item.course_name}, period ${item.period}` : `${item.teacher ?? "the open"} grade ${item.grades.join(", ")} class`} at school ${schoolId}`,
      ...(saved === 1 && { studentId: chosen[0].id }),
    });
    return done(`Saved for ${countStudents(saved)}.`);
  });
}

/** Takes students out of a period's class, or out of their classroom (0). */
export async function takeOut(
  schoolId: string,
  ids: string[],
  slot: number,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (!isList(ids) || !Number.isInteger(slot) || slot < 0 || slot > 12) {
    return failed("Choose students and a period.");
  }
  return save("Taking students out of next year's classes", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rowCount } = await query(
      `DELETE FROM public.planned_places p USING public.planned_classes c
       WHERE c.planned_id = p.planned_id AND c.school_id = $1
         AND p.school_year = ${NEXT_YEAR} AND p.slot = $3::smallint
         AND p.student_uuid = ANY ($2::uuid[])`,
      [schoolId, ids, slot],
    );
    if (!rowCount) return failed("None of them had a class then.");
    await logAccess(user, PLACE, {
      detail: `${countStudents(rowCount)} taken out of ${slot ? `period ${slot}` : "their classroom"} at school ${schoolId}`,
      ...(ids.length === 1 && { studentId: ids[0] }),
    });
    return done(`Saved for ${countStudents(rowCount)}.`);
  });
}

/** Empties every class at a school, to begin again. */
export async function clearPlaces(schoolId: string): Promise<SaveState> {
  const user = await requireSignedIn();
  return save("Clearing next year's classes", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const { rowCount } = await query(
      `DELETE FROM public.planned_places p USING public.planned_classes c
       WHERE c.planned_id = p.planned_id AND c.school_id = $1
         AND p.school_year = ${NEXT_YEAR}`,
      [schoolId],
    );
    await logAccess(user, PLACE, {
      detail: `Emptied every class at school ${schoolId}`,
    });
    return done(rowCount ? "Every class is empty now." : "Already empty.");
  });
}

type Taken = { id: string; now: string[]; last: string[]; before: string[] };

/** The classes with a period each student has had, for a whole district. */
async function loadHistory(districtId: string) {
  const { rows } = await query<Taken>(
    `SELECT g.student_uuid AS id,
       coalesce(array_agg(DISTINCT c.course_name)
         FILTER (WHERE c.school_year = y.this), '{}') AS now,
       coalesce(array_agg(DISTINCT c.course_name)
         FILTER (WHERE c.school_year = y.last), '{}') AS last,
       coalesce(array_agg(DISTINCT c.course_name)
         FILTER (WHERE c.school_year < y.this), '{}') AS before
     FROM public.student_classes g JOIN public.classes c USING (class_id)
     JOIN public.schools s USING (school_id)
     CROSS JOIN (SELECT ${THIS_YEAR} AS this,
       (left(${THIS_YEAR}, 4)::int - 1) || '-' || left(${THIS_YEAR}, 4) AS last
     ) y
     WHERE s.district_id = $1 AND c.period IS NOT NULL AND g.left_on IS NULL
     GROUP BY 1`,
    [districtId],
  );
  return new Map(rows.map((row) => [row.id, row]));
}

/** Finds classes for everyone at a school who is still missing some. */
export async function placeRest(schoolId: string): Promise<SaveState> {
  const user = await requireSignedIn();
  return save("Placing students automatically", async () => {
    if (!(await canManage(user, schoolId))) return failed(NOT_ALLOWED);
    const plan = await loadSchoolPlan(schoolId);
    if (!plan) return failed(NOT_STARTED);
    const { rows: districts } = await query<{ district_id: string }>(
      "SELECT district_id FROM public.schools WHERE school_id = $1",
      [schoolId],
    );
    const history = await loadHistory(districts[0].district_id);
    const paths = plan.everyone.flatMap(({ id, grade }): Path[] => {
      const own = history.get(id);
      return own && hasPeriods(grade) ? [{ grade, ...own }] : [];
    });
    const places = autoPlace(
      plan.classes.map((item) => ({
        id: item.planned_id,
        course: item.course_name,
        period: item.period,
        grades: item.grades,
        seats: item.seat_limit,
      })),
      plan.students.map(({ id, grade, repeats, places }) => ({
        id,
        grade,
        repeats,
        places,
        took: history.get(id)?.now ?? [],
        before: history.get(id)?.before ?? [],
      })),
      paths,
    );
    if (places.length === 0) {
      return failed(
        "There's nothing more to fill in. Anyone still missing a class needs more seats or another class.",
      );
    }
    // Skips a period someone else has just filled, or a class just removed.
    const { rowCount } = await query(
      `INSERT INTO public.planned_places AS p
         (student_uuid, school_year, slot, planned_id, placed_by)
       SELECT x.student, c.school_year, c.slot, c.planned_id, $2::text
       FROM jsonb_to_recordset($1::jsonb) AS x(student uuid, planned bigint)
       JOIN public.planned_classes c ON c.planned_id = x.planned
       WHERE c.school_id = $3 AND c.school_year = ${NEXT_YEAR}
       ON CONFLICT (student_uuid, school_year, slot) DO UPDATE SET
         planned_id = excluded.planned_id, placed_by = excluded.placed_by,
         placed_at = now()
       -- Only over a place at another school, from before their plans changed.
       WHERE NOT EXISTS (SELECT 1 FROM public.planned_classes old
         WHERE old.planned_id = p.planned_id AND old.school_id = $3)`,
      [JSON.stringify(places), user.username, schoolId],
    );
    const count = countStudents(
      new Set(places.map(({ student }) => student)).size,
    );
    await logAccess(user, PLACE, {
      detail: `${rowCount} places filled automatically for ${count} at school ${schoolId}`,
    });
    return done(
      `Found classes for ${count}. Look over the Check tab for anyone still missing one.`,
    );
  });
}

/** The plan covers a whole district, so only people who see all of it. */
const canPublish = (user: User) =>
  canManageSchedule(user) && user.scope.type === "all";
const DISTRICT_ONLY = "Only district staff can do this.";

async function loadPlan(districtId: string) {
  const { rows } = await query<{
    school_year: string;
    first_day: string | null;
    last_day: string | null;
    published_at: Date | null;
  }>(
    `SELECT school_year, first_day, last_day, published_at
     FROM public.year_plans
     WHERE district_id = $1 AND school_year = ${NEXT_YEAR}`,
    [districtId],
  );
  return rows[0];
}

/** Sets next year's first and last days of school. */
export async function saveDates(
  districtId: string,
  _previous: SaveState,
  formData: FormData,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (typeof districtId !== "string" || !canPublish(user)) {
    return failed(DISTRICT_ONLY);
  }
  const first = read(formData, "first");
  const last = read(formData, "last");
  if (!isDay(first) || !isDay(last)) return failed("Choose both dates.");
  return save("Saving next year's dates", async () => {
    const [plan, { days }] = await Promise.all([
      loadPlan(districtId),
      loadThisYear(districtId),
    ]);
    if (!plan) return failed(NOT_STARTED);
    if (
      schoolYearOf(first) !== plan.school_year ||
      schoolYearOf(last) !== plan.school_year
    ) {
      const [from, to] = plan.school_year.split("-");
      return failed(`Both dates need to be from July ${from} to June ${to}.`);
    }
    if (last <= first) return failed("The last day is after the first.");
    if (first <= (days.at(-1) ?? "")) {
      return failed("Next year starts after this year's last day.");
    }
    await query(
      `UPDATE public.year_plans SET first_day = $2::date, last_day = $3::date
       WHERE district_id = $1 AND school_year = ${NEXT_YEAR}`,
      [districtId, first, last],
    );
    await logAccess(user, "Planned next year's dates", {
      detail: `${plan.school_year}: ${first} to ${last}`,
    });
    return done("Saved.");
  });
}

/** Lets teachers and families see next year's classes, or hides them again. */
export async function publishPlan(
  districtId: string,
  isPublic: boolean,
): Promise<SaveState> {
  const user = await requireSignedIn();
  if (
    typeof districtId !== "string" ||
    typeof isPublic !== "boolean" ||
    !canPublish(user)
  ) {
    return failed(DISTRICT_ONLY);
  }
  return save("Publishing next year", async () => {
    const plan = await loadPlan(districtId);
    if (!plan) return failed(NOT_STARTED);
    if (isPublic) {
      if (!plan.first_day)
        return failed("Choose the first and last day first.");
      const { schools } = await loadChecks(districtId);
      const blocks = schools.reduce(
        (sum, { check, needs }) => sum + countBlocks(check) + needs,
        0,
      );
      if (blocks > 0) {
        return failed(
          `${countStudents(blocks)} still ${blocks === 1 ? "needs" : "need"} a school or a class.`,
        );
      }
    }
    await query(
      `UPDATE public.year_plans SET
         published_at = CASE WHEN $2::boolean THEN now() END,
         published_by = CASE WHEN $2::boolean THEN $3::text END
       WHERE district_id = $1 AND school_year = ${NEXT_YEAR}`,
      [districtId, isPublic, user.username],
    );
    await logAccess(
      user,
      isPublic ? "Published next year" : "Hid next year again",
      { detail: plan.school_year },
    );
    return done(
      isPublic
        ? "Published. Teachers and families can see next year's classes now."
        : "Hidden. Only staff who plan schedules can see it.",
    );
  });
}

/**
 * Makes the plan the portal's current school year: ends this year's
 * enrollments, and creates next year's with their classes and calendar.
 */
export async function switchYear(districtId: string): Promise<SaveState> {
  const user = await requireSignedIn();
  if (typeof districtId !== "string" || !canPublish(user)) {
    return failed(DISTRICT_ONLY);
  }
  return save("Switching to next year", async () => {
    const [plan, thisYear, others] = await Promise.all([
      loadPlan(districtId),
      loadThisYear(districtId),
      query(
        `SELECT 1 FROM public.classes c JOIN public.schools s USING (school_id)
         WHERE c.school_year = ${THIS_YEAR} AND s.district_id <> $1 LIMIT 1`,
        [districtId],
      ),
    ]);
    if (!plan) return failed(NOT_STARTED);
    if (!plan.published_at || !plan.first_day || !plan.last_day) {
      return failed("Publish the plan first.");
    }
    // The newest classes decide the school year for the whole portal.
    if (others.rows.length > 0) {
      return failed("Another district is still using this school year.");
    }
    const lastDay = thisYear.days.at(-1);
    if (!lastDay) return failed("This year has no school days.");
    const over = [lastDay, thisYear.closes_on ?? ""].sort().at(-1)!;
    if (today() <= over) {
      return failed(
        `You can switch once this year's grades have closed, after ${over}.`,
      );
    }

    const { students, gradesOf, schools, groups } =
      await loadChecks(districtId);
    const noTeacher = schools.reduce(
      (sum, { check }) => sum + check.noTeacher.length,
      0,
    );
    if (noTeacher > 0) {
      return failed(
        `${noTeacher} ${noTeacher === 1 ? "class still needs" : "classes still need"} a teacher.`,
      );
    }
    const blocks = schools.reduce(
      (sum, { check, needs }) => sum + countBlocks(check) + needs,
      0,
    );
    if (blocks > 0) {
      return failed(
        `${countStudents(blocks)} still ${blocks === 1 ? "needs" : "need"} a school or a class.`,
      );
    }
    const { rows: off } = await query<{ day: string }>(
      "SELECT day FROM public.days_off WHERE district_id = $1",
      [districtId],
    );
    const days = planSchoolDays(
      plan.first_day,
      plan.last_day,
      thisYear.days,
      new Set(off.map(({ day }) => day)),
    );
    if (days.length === 0) return failed("Next year has no school days.");
    const steps = students.map((student) => {
      const { step, school_id, grade } = planStep(student, gradesOf);
      return { id: student.id, step, school_id, grade };
    });
    const places = [...groups.values()].flatMap((group) =>
      group.flatMap(({ id, places }) =>
        places.map((planned) => ({ id, planned })),
      ),
    );

    // One statement, so either all of the new year is there or none of it.
    const { rows } = await query<Partial<Record<string, number>>>(
      `WITH plan AS MATERIALIZED (
         -- Only one switch can win, even if two people press the button.
         UPDATE public.year_plans SET switched_at = now(), switched_by = $2::text
         WHERE district_id = $1::text AND school_year = $3::text
           AND switched_at IS NULL AND published_at IS NOT NULL
         RETURNING *
       ), step AS MATERIALIZED (
         SELECT x.* FROM plan, jsonb_to_recordset($4::jsonb)
           AS x(id uuid, step text, school_id text, grade text)
       ), latest AS MATERIALIZED (
         SELECT DISTINCT ON (e.student_uuid) e.enrollment_id
         FROM public.enrollments e JOIN step ON step.id = e.student_uuid
         ORDER BY e.student_uuid, e.entry_date DESC, e.enrollment_id
       ), ended AS (
         UPDATE public.enrollments e SET
           exit_date = greatest($5::date, e.entry_date),
           exit_reason = 'Completed school year',
           updated_at = now(), updated_by = $2::text
         FROM latest WHERE e.enrollment_id = latest.enrollment_id
       ), entered AS (
         INSERT INTO public.enrollments (district_id, student_uuid, school_id,
           school_year, grade_level, entry_date, updated_by)
         SELECT plan.district_id, step.id, step.school_id, plan.school_year,
           step.grade, plan.first_day, $2::text
         FROM step, plan WHERE step.school_id IS NOT NULL
         RETURNING 1
       ), gone AS (
         UPDATE public.students s SET
           status = CASE step.step WHEN 'graduates' THEN 'Graduated'
             ELSE 'Withdrawn' END,
           updated_at = now(), updated_by = $2::text
         FROM step WHERE s.id = step.id AND step.school_id IS NULL
         RETURNING 1
       ), planned AS MATERIALIZED (
         -- An elementary classroom is a class for each of its subjects.
         SELECT nextval(pg_get_serial_sequence('public.classes', 'class_id'))
           AS class_id, p.*
         FROM (
           SELECT c.planned_id, c.school_id, c.teacher_id, c.course_name,
             c.period, c.room, c.seat_limit, c.credits
           FROM public.planned_classes c JOIN plan USING (district_id, school_year)
           WHERE c.period IS NOT NULL
           UNION ALL
           SELECT c.planned_id, c.school_id, c.teacher_id, subject.name, NULL,
             c.room, c.seat_limit, NULL
           FROM public.planned_classes c JOIN plan USING (district_id, school_year)
           CROSS JOIN LATERAL (
             SELECT DISTINCT o.course_name AS name FROM public.classes o
             JOIN public.schools s USING (school_id)
             WHERE s.district_id = c.district_id AND o.period IS NULL
               AND o.school_year = ${THIS_YEAR}
           ) subject
           WHERE c.period IS NULL
         ) p
       ), created AS (
         INSERT INTO public.classes (class_id, school_id, teacher_id,
           school_year, course_name, period, room, grading_scale, credits,
           seat_limit)
         SELECT p.class_id, p.school_id, p.teacher_id, plan.school_year,
           p.course_name, p.period, p.room,
           CASE WHEN p.period IS NULL THEN '1-4' ELSE 'percent' END,
           p.credits, p.seat_limit
         FROM planned p, plan
         RETURNING 1
       ), seated AS (
         INSERT INTO public.student_classes (student_uuid, class_id)
         SELECT x.id, p.class_id
         FROM jsonb_to_recordset($6::jsonb) AS x(id uuid, planned bigint)
         JOIN planned p ON p.planned_id = x.planned
         RETURNING 1
       ), days AS (
         INSERT INTO public.school_days (district_id, day, school_year)
         SELECT plan.district_id, day, plan.school_year
         FROM plan, unnest($7::date[]) AS day
         ON CONFLICT DO NOTHING
       ), terms AS (
         INSERT INTO public.grading_periods (district_id, school_year, term,
           from_day, to_day, closes_on, updated_by)
         SELECT plan.district_id, plan.school_year, x.term, x.from_day,
           x.to_day, x.closes_on, $2::text
         FROM plan, jsonb_to_recordset($8::jsonb)
           AS x(term text, from_day date, to_day date, closes_on date)
         ON CONFLICT DO NOTHING
       )
       SELECT (SELECT count(*)::int FROM plan) AS plans,
         (SELECT count(*)::int FROM entered) AS students,
         (SELECT count(*)::int FROM gone) AS gone,
         (SELECT count(*)::int FROM created) AS classes,
         (SELECT count(*)::int FROM seated) AS places`,
      [
        districtId,
        user.username,
        plan.school_year,
        JSON.stringify(steps),
        lastDay,
        JSON.stringify(places),
        days,
        JSON.stringify(splitTerms(days)),
      ],
    );
    const [result] = rows;
    if (!result.plans) return failed("Someone else has just switched.");
    await logAccess(user, "Switched to next year", {
      detail: `${plan.school_year}: ${result.students} students, ${result.classes} classes, ${result.places} places, ${result.gone} left or graduated`,
    });
    return done(`The portal is on ${plan.school_year} now.`);
  });
}
