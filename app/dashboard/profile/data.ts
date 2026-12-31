import { visibleSchools, visibleStudents } from "../../lib/access";
import { query } from "../../lib/db";
import { getOwnPhotoUrl, getPhotoUrls } from "../../lib/photos";
import type { User } from "../../lib/session";

export type Profile = {
  name: string;
  email: string | null;
  /** Where they belong, such as their school or their children. */
  about: { label: string; value: string }[];
  /** "MM-DD" */
  birthday: string | null;
  photoUrl: string | undefined;
  /** Whether they chose the picture, so they can remove it. */
  hasOwnPhoto: boolean;
};

const gradeName = (grade: string) =>
  grade === "K" || grade === "TK" ? grade : `Grade ${grade}`;

async function loadAbout(user: User): Promise<Profile["about"]> {
  const { scope } = user;
  const params: unknown[] = [];
  if (scope.type === "all") return [{ label: "Schools", value: "All schools" }];
  if (scope.type === "family") {
    const { rows } = await query<{
      name: string;
      grade: string | null;
      school: string | null;
    }>(
      `SELECT coalesce(s.preferred_name, s.first_name) || ' ' || s.last_name
           AS name, e.grade_level AS grade, e.school_name AS school
       FROM public.students s
       LEFT JOIN LATERAL (
         SELECT e.grade_level, sc.school_name FROM public.enrollments e
         JOIN public.schools sc USING (school_id)
         WHERE e.student_uuid = s.id
         ORDER BY e.entry_date DESC, e.enrollment_id LIMIT 1
       ) e ON true
       WHERE ${visibleStudents(user, "s.id", params)}
       ORDER BY s.first_name, s.id`,
      params,
    );
    if (user.group === "student") {
      return rows
        .slice(0, 1)
        .flatMap(({ grade, school }) => [
          ...(school ? [{ label: "School", value: school }] : []),
          ...(grade ? [{ label: "Grade", value: grade }] : []),
        ]);
    }
    return rows.length === 0
      ? []
      : [
          {
            label: rows.length === 1 ? "Child" : "Children",
            value: rows
              .map(({ name, grade }) =>
                grade ? `${name} (${gradeName(grade)})` : name,
              )
              .join(", "),
          },
        ];
  }
  const { rows } = await query<{ school_name: string }>(
    `SELECT s.school_name FROM public.schools s
     WHERE ${visibleSchools(user, "s.school_id", params)}
     ORDER BY s.school_name`,
    params,
  );
  return rows.length === 0
    ? []
    : [
        {
          label: rows.length === 1 ? "School" : "Schools",
          value: rows.map(({ school_name }) => school_name).join(", "),
        },
      ];
}

/** What the signed-in person's own menu says about them. */
export async function loadProfile(user: User): Promise<Profile> {
  const studentId =
    user.group === "student" && user.scope.type === "family"
      ? user.scope.studentIds[0]
      : undefined;
  const [{ rows }, about] = await Promise.all([
    query<{
      full_name: string | null;
      email: string | null;
      photo_id: string | null;
      student_name: string | null;
      student_birthday: string | null;
    }>(
      `SELECT u.full_name, u.email, u.photo_id,
         coalesce(s.preferred_name, s.first_name) || ' ' || s.last_name
           AS student_name,
         to_char(s.date_of_birth, 'MM-DD') AS student_birthday
       FROM public.portal_users u
       LEFT JOIN public.students s ON s.id = $2::uuid
       WHERE u.user_id = $1`,
      [user.id, studentId ?? null],
    ),
    loadAbout(user),
  ]);
  const row = rows[0];
  const own = row?.photo_id
    ? await getOwnPhotoUrl(user.id, row.photo_id)
    : undefined;
  return {
    name: row?.full_name ?? row?.student_name ?? user.username,
    email: row?.email ?? null,
    about,
    birthday: row?.student_birthday ?? user.birthday,
    // Students have a school photo until they choose their own.
    photoUrl:
      own ??
      (studentId
        ? (await getPhotoUrls([studentId])).get(studentId)
        : undefined),
    hasOwnPhoto: Boolean(row?.photo_id),
  };
}
