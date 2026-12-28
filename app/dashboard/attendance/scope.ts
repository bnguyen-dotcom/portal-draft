import { loadCalendar, loadDistrictsAndSchools } from "../../lib/attendance";
import { query } from "../../lib/db";
import { today as getToday } from "../../lib/school-calendar";
import type { User } from "../../lib/session";
import type { ChartQuery } from "./chart-options";

type Params = Record<string, string | string[] | undefined>;

/**
 * The schools someone's attendance pages cover, or null for all of them.
 * Teachers only see their own students, so each school comes with the teacher.
 * Families get none, because these pages are about whole schools.
 */
export async function loadAllowedSchools({ scope }: User) {
  if (scope.type === "all") return null;
  if (scope.type === "schools") {
    return new Map(scope.schoolIds.map((id) => [id, ""]));
  }
  if (scope.type === "family") return new Map<string, string>();
  const { rows } = await query<{ school_id: string; teacher_id: string }>(
    `SELECT school_id, teacher_id FROM public.teachers
     WHERE teacher_id = ANY ($1::uuid[])`,
    [scope.teacherIds],
  );
  return new Map(rows.map((row) => [row.school_id, row.teacher_id]));
}

/** Limits a chart to what this person may see, whatever they asked for. */
export async function restrictChart(
  user: User,
  input: ChartQuery,
): Promise<ChartQuery | null> {
  const allowed = await loadAllowedSchools(user);
  if (!allowed) return input;
  const teacherId = allowed.get(input?.schoolId);
  if (teacherId === undefined) return null;
  return { ...input, teacherId: teacherId || input.teacherId };
}

/**
 * Works out which district, school and school year the URL asks for, falling
 * back to the first district, all of its schools and the current year. People
 * who only see some schools always get one of theirs.
 */
export async function loadScope(
  user: User,
  { district: districtId, school: schoolId, year }: Params,
) {
  const [all, allowed] = await Promise.all([
    loadDistrictsAndSchools(),
    loadAllowedSchools(user),
  ]);
  const schools = all.schools.filter(
    (item) => !allowed || allowed.has(item.school_id),
  );
  const districts = all.districts.filter(
    (item) =>
      !allowed ||
      schools.some((school) => school.district_id === item.district_id),
  );
  const school =
    schools.find((item) => item.school_id === schoolId) ??
    (allowed ? schools[0] : undefined);
  const district =
    districts.find(
      (item) => item.district_id === (school?.district_id ?? districtId),
    ) ?? districts[0];
  if (!district) return null;

  const today = getToday();
  const calendar = await loadCalendar(district.district_id);
  const started = [...calendar.keys()].filter(
    (name) => calendar.get(name)![0] <= today,
  );
  const schoolYear =
    typeof year === "string" && started.includes(year) ? year : started[0];
  if (!schoolYear) return null;

  return {
    districts,
    schools: schools.filter(
      (item) => item.district_id === district.district_id,
    ),
    years: started,
    yearRanges: started.map((name) => {
      const days = calendar.get(name)!;
      const last = days[days.length - 1];
      return { label: name, from: days[0], to: last < today ? last : today };
    }),
    district,
    school,
    canSeeAllSchools: !allowed,
    /** Set for teachers: only this teacher's students count. */
    teacherId: (school && allowed?.get(school.school_id)) || undefined,
    schoolYear,
    days: calendar.get(schoolYear)!,
    today,
  };
}
