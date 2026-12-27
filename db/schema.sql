-- Creates the portal's tables. Safe to run again: existing tables are kept.
-- Apply with: npm run db:setup

CREATE TABLE IF NOT EXISTS districts (
  district_id   text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  district_name text NOT NULL
);

CREATE TABLE IF NOT EXISTS schools (
  school_id     text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  district_id   text NOT NULL REFERENCES districts (district_id),
  school_name   text NOT NULL,
  school_level  text,
  lowest_grade  text,
  highest_grade text,
  city          text,
  state         text,
  zip_code      text,
  UNIQUE (school_id, district_id)
);

CREATE TABLE IF NOT EXISTS students (
  id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  district_id    text NOT NULL REFERENCES districts (district_id),
  student_id     text NOT NULL, -- text, so leading zeros are kept
  local_id       text,
  first_name     text NOT NULL,
  middle_name    text,
  last_name      text NOT NULL,
  preferred_name text,
  date_of_birth  date NOT NULL,
  gender         text,
  address_line1  text,
  address_line2  text,
  city           text,
  state          text,
  zip_code       text,
  home_language  text,
  status         text NOT NULL DEFAULT 'Active',
  created_at     timestamptz NOT NULL DEFAULT now(),
  updated_at     timestamptz NOT NULL DEFAULT now(),
  updated_by     text,
  UNIQUE (district_id, student_id),
  UNIQUE (id, district_id)
);

-- The two-column foreign keys below make sure that a student, their school and
-- their guardians all belong to the same district.
CREATE TABLE IF NOT EXISTS enrollments (
  enrollment_id text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  district_id   text NOT NULL REFERENCES districts (district_id),
  student_uuid  uuid NOT NULL,
  school_id     text NOT NULL,
  school_year   text NOT NULL,
  grade_level   text NOT NULL,
  entry_date    date NOT NULL,
  exit_date     date,
  exit_reason   text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  updated_by    text,
  FOREIGN KEY (student_uuid, district_id) REFERENCES students (id, district_id),
  FOREIGN KEY (school_id, district_id) REFERENCES schools (school_id, district_id),
  CHECK (exit_date >= entry_date)
);
CREATE INDEX IF NOT EXISTS enrollments_student_idx ON enrollments (student_uuid);

CREATE TABLE IF NOT EXISTS guardians (
  guardian_id        text PRIMARY KEY DEFAULT gen_random_uuid()::text,
  district_id        text NOT NULL REFERENCES districts (district_id),
  student_uuid       uuid NOT NULL,
  first_name         text NOT NULL,
  last_name          text NOT NULL,
  relationship       text,
  phone              text,
  email              text,
  preferred_language text,
  is_primary         boolean NOT NULL DEFAULT false,
  can_pick_up        boolean NOT NULL DEFAULT false,
  can_view_records   boolean NOT NULL DEFAULT false,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  updated_by         text,
  FOREIGN KEY (student_uuid, district_id) REFERENCES students (id, district_id)
);
CREATE INDEX IF NOT EXISTS guardians_student_idx ON guardians (student_uuid);

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE TRIGGER students_updated_at BEFORE UPDATE ON students
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE OR REPLACE TRIGGER enrollments_updated_at BEFORE UPDATE ON enrollments
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE OR REPLACE TRIGGER guardians_updated_at BEFORE UPDATE ON guardians
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
