import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = join(import.meta.dirname, "../migrations");
const DATE = 1082;

const uuid = (number: number) =>
  `00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

/** Ana and Ben are at North, Cal at South. Dee moved from North to South. */
export const students = {
  ana: uuid(1),
  ben: uuid(2),
  cal: uuid(3),
  dee: uuid(4),
};
export const teachers = { tess: uuid(11), theo: uuid(12), tina: uuid(13) };
/** Each one is a class of one teacher, in period 1. */
export const classes = { tess: 1, theo: 2, tina: 3, tessLastYear: 4 };
export const THIS_YEAR = "2026-2027";
export const LAST_YEAR = "2025-2026";

/** An empty database, made by the same files that make the real one. */
async function createDatabase() {
  const db = new PGlite({ parsers: { [DATE]: (value) => value } });
  for (const file of readdirSync(MIGRATIONS).sort()) {
    await db.exec(readFileSync(join(MIGRATIONS, file), "utf8"));
  }
  await addPeople(db);
  return db;
}

async function addPeople(db: PGlite) {
  const { ana, ben, cal, dee } = students;
  const { tess, theo, tina } = teachers;
  await db.exec(`
    INSERT INTO districts (district_id, district_name) VALUES ('D', 'District');
    INSERT INTO schools (school_id, district_id, school_name)
    VALUES ('north', 'D', 'North'), ('south', 'D', 'South');

    INSERT INTO school_days (district_id, day, school_year)
    SELECT 'D', d::date, '${THIS_YEAR}'
    FROM generate_series('2026-08-13'::date, '2026-12-18', '1 day') d
    WHERE extract(isodow FROM d) < 6;
    INSERT INTO school_days (district_id, day, school_year)
    SELECT 'D', d::date, '${LAST_YEAR}'
    FROM generate_series('2025-08-14'::date, '2026-06-05', '1 day') d
    WHERE extract(isodow FROM d) < 6;

    INSERT INTO students (id, district_id, student_id, first_name, last_name,
      date_of_birth, status)
    VALUES ('${ana}', 'D', '0000000001', 'Ana', 'A', '2013-03-04', 'Active'),
      ('${ben}', 'D', '0000000002', 'Ben', 'B', '2013-03-04', 'Active'),
      ('${cal}', 'D', '0000000003', 'Cal', 'C', '2013-03-04', 'Active'),
      ('${dee}', 'D', '0000000004', 'Dee', 'D', '2013-03-04', 'Active');

    INSERT INTO enrollments (enrollment_id, district_id, student_uuid,
      school_id, school_year, grade_level, entry_date, exit_date, exit_reason)
    VALUES
      ('ana-last-year', 'D', '${ana}', 'north', '${LAST_YEAR}', '7',
        '2025-08-14', '2026-06-05', 'Completed school year'),
      ('ana', 'D', '${ana}', 'north', '${THIS_YEAR}', '8', '2026-08-13',
        NULL, NULL),
      ('ben', 'D', '${ben}', 'north', '${THIS_YEAR}', '8', '2026-08-13',
        NULL, NULL),
      ('cal', 'D', '${cal}', 'south', '${THIS_YEAR}', '8', '2026-08-13',
        NULL, NULL),
      ('dee-north', 'D', '${dee}', 'north', '${THIS_YEAR}', '8', '2026-08-13',
        '2026-10-01', 'Moved to another school in this district'),
      ('dee', 'D', '${dee}', 'south', '${THIS_YEAR}', '8', '2026-10-02',
        NULL, NULL);

    INSERT INTO teachers (teacher_id, district_id, school_id, first_name,
      last_name, department)
    VALUES ('${tess}', 'D', 'north', 'Tess', 'T', 'Math'),
      ('${theo}', 'D', 'north', 'Theo', 'T', 'Math'),
      ('${tina}', 'D', 'south', 'Tina', 'T', 'Math');
    INSERT INTO classes (class_id, school_id, teacher_id, school_year,
      course_name, period, grading_scale)
    VALUES
      (${classes.tess}, 'north', '${tess}', '${THIS_YEAR}', 'Math', 1, 'percent'),
      (${classes.theo}, 'north', '${theo}', '${THIS_YEAR}', 'Math', 1, 'percent'),
      (${classes.tina}, 'south', '${tina}', '${THIS_YEAR}', 'Math', 1, 'percent'),
      (${classes.tessLastYear}, 'north', '${tess}', '${LAST_YEAR}', 'Math', 1,
        'percent');
    INSERT INTO student_classes (student_uuid, class_id)
    VALUES ('${ana}', ${classes.tess}), ('${ben}', ${classes.theo}),
      ('${cal}', ${classes.tina}), ('${dee}', ${classes.tina}),
      ('${ben}', ${classes.tessLastYear});

    INSERT INTO guardians (guardian_id, district_id, student_uuid, first_name,
      last_name, relationship, is_primary, can_view_records)
    VALUES ('gus-ana', 'D', '${ana}', 'Gus', 'G', 'Father', true, true),
      ('gus-cal', 'D', '${cal}', 'Gus', 'G', 'Father', true, true),
      ('hal-ben', 'D', '${ben}', 'Hal', 'H', 'Father', true, false);

    INSERT INTO portal_users (user_id, username, group_name, school_ids,
      teacher_ids, student_ids, guardian_ids, can_back_up)
    VALUES
      ('mainAdmin', 'mainAdmin', 'admin', '{}', '{}', '{}', '{}', true),
      ('admin', 'admin', 'admin', '{}', '{}', '{}', '{}', false),
      ('district', 'district', 'district', '{}', '{}', '{}', '{}', false),
      ('northOffice', 'northOffice', 'office', '{north}', '{}', '{}', '{}',
        false),
      ('southOffice', 'southOffice', 'office', '{south}', '{}', '{}', '{}',
        false),
      ('tess', 'tess', 'teacher', '{}', '{${tess}}', '{}', '{}', false),
      ('ana', 'ana', 'student', '{}', '{}', '{${ana}}', '{}', false),
      ('gus', 'gus', 'parent', '{}', '{}', '{}', '{gus-ana,gus-cal}', false),
      ('hal', 'hal', 'parent', '{}', '{}', '{}', '{hal-ben}', false),
      ('closed', 'closed', 'admin', '{}', '{}', '{}', '{}', true),
      ('newcomer', 'newcomer', NULL, '{}', '{}', '{}', '{}', false);
    -- They all use an authenticator app.
    UPDATE portal_users SET mfa_at = '2020-01-01', is_active =
      username <> 'closed';
  `);
}

export const database = createDatabase();
