-- Attendance. Students count as present on every school day they're enrolled
-- unless there's a row in absences, so only the exceptions are stored.

-- State codes, needed for the CALPADS file.
ALTER TABLE public.districts
  ADD COLUMN state_code text CHECK (state_code ~ '^[0-9]{7}$'); -- county-district
ALTER TABLE public.schools
  ADD COLUMN state_code text CHECK (state_code ~ '^[0-9]{7}$');

-- The days school is in session.
CREATE TABLE public.school_days (
  district_id text NOT NULL REFERENCES public.districts (district_id),
  day         date NOT NULL,
  school_year text NOT NULL,
  PRIMARY KEY (district_id, day)
);

CREATE TABLE public.absences (
  student_uuid uuid NOT NULL REFERENCES public.students (id),
  day          date NOT NULL,
  kind         text NOT NULL CHECK (kind IN (
    'excused', 'unexcused',           -- absent all day
    'out_suspension', 'in_suspension',
    'study_credit', 'study_no_credit', -- independent study
    'part_excused', 'part_unexcused'  -- missed over 30 minutes, but not all day
  )),
  reason       text,
  periods      smallint[], -- the periods missed, for part of a day
  updated_by   text,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_uuid, day)
);

-- Who confirmed attendance for a school, grade and day.
CREATE TABLE public.attendance_rolls (
  school_id   text NOT NULL REFERENCES public.schools (school_id),
  grade_level text NOT NULL,
  day         date NOT NULL,
  saved_by    text NOT NULL,
  saved_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (school_id, grade_level, day)
);

-- Every change made in the portal, so an auditor can see what was corrected.
CREATE TABLE public.attendance_changes (
  change_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_uuid uuid NOT NULL REFERENCES public.students (id),
  day          date NOT NULL,
  old_kind     text NOT NULL,
  new_kind     text NOT NULL,
  changed_by   text NOT NULL,
  changed_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attendance_changes_student_idx
  ON public.attendance_changes (student_uuid, day);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.school_days ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_rolls ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_changes ENABLE ROW LEVEL SECURITY;
