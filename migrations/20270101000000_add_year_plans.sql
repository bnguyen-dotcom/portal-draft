-- A draft of next school year. It has its own tables because the newest year in
-- public.classes is the one the whole portal shows as the current year.
CREATE TABLE public.year_plans (
  district_id text NOT NULL REFERENCES public.districts (district_id),
  school_year text NOT NULL CHECK (school_year ~ '^20[0-9]{2}-20[0-9]{2}$'),
  started_by  text NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (district_id, school_year)
);

-- One row for each class with a period, and one for each elementary classroom,
-- which has grades instead of a class name.
CREATE TABLE public.planned_classes (
  planned_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  district_id text NOT NULL,
  school_year text NOT NULL,
  school_id   text NOT NULL,
  teacher_id  uuid, -- null until someone is chosen
  course_name text CHECK (length(course_name) BETWEEN 1 AND 60),
  period      smallint CHECK (period BETWEEN 1 AND 12),
  grades      text[] NOT NULL DEFAULT '{}',
  room        text,
  seat_limit  smallint CHECK (seat_limit BETWEEN 1 AND 100),
  credits     numeric(3, 1), -- high school only
  -- Goes up with every change, so two people can't undo each other's.
  version     integer NOT NULL DEFAULT 1,
  CHECK ((period IS NULL) = (course_name IS NULL)),
  FOREIGN KEY (district_id, school_year)
    REFERENCES public.year_plans (district_id, school_year) ON DELETE CASCADE,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (school_id, district_id),
  FOREIGN KEY (teacher_id, school_id) REFERENCES public.teachers (teacher_id, school_id),
  UNIQUE (teacher_id, school_year, period)
);
CREATE INDEX planned_classes_school_idx ON public.planned_classes (school_id, school_year);
CREATE UNIQUE INDEX planned_classes_homeroom_idx
  ON public.planned_classes (teacher_id, school_year) WHERE period IS NULL;
CREATE UNIQUE INDEX planned_classes_room_idx
  ON public.planned_classes (school_id, school_year, period, lower(room))
  WHERE period IS NOT NULL AND room IS NOT NULL;

-- Only students who don't simply move up a grade at their school. Everyone else
-- follows from this year's enrollment.
CREATE TABLE public.planned_students (
  district_id  text NOT NULL,
  school_year  text NOT NULL,
  student_uuid uuid NOT NULL,
  choice       text NOT NULL CHECK (choice IN ('school', 'repeat', 'leaving')),
  school_id    text,
  planned_by   text NOT NULL,
  planned_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_uuid, school_year),
  CHECK ((choice = 'school') = (school_id IS NOT NULL)),
  FOREIGN KEY (district_id, school_year)
    REFERENCES public.year_plans (district_id, school_year) ON DELETE CASCADE,
  FOREIGN KEY (student_uuid, district_id)
    REFERENCES public.students (id, district_id) ON DELETE CASCADE,
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (school_id, district_id)
);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.year_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planned_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.planned_students ENABLE ROW LEVEL SECURITY;
