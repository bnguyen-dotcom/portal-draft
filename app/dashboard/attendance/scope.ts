import {
  loadCalendar,
  loadDistrictsAndSchools,
} from "../../lib/attendance";
import { today as getToday } from "../../lib/school-calendar";

type Params = Record<string, string | string[] | undefined>;

/**
 * Works out which district, school and school year the URL asks for, falling
 * back to the first district, all of its schools and the current year.
 */
export async function loadScope({ district: districtId, school: schoolId, year }: Params) {
  const { districts, schools } = await loadDistrictsAndSchools();
  const school = schools.find((item) => item.school_id === schoolId);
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
    schools: schools.filter((item) => item.district_id === district.district_id),
    years: started,
    yearRanges: started.map((name) => {
      const days = calendar.get(name)!;
      const last = days[days.length - 1];
      return { label: name, from: days[0], to: last < today ? last : today };
    }),
    district,
    school,
    schoolYear,
    days: calendar.get(schoolYear)!,
    today,
  };
}
