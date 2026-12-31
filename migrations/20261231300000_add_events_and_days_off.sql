-- Things on a school's calendar, such as an open house or a minimum day.
CREATE TABLE public.school_events (
  event_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  district_id text NOT NULL REFERENCES public.districts (district_id),
  school_id   text, -- null for every school in the district
  title       text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  starts_on   date NOT NULL,
  ends_on     date NOT NULL,
  starts_at   time,
  created_by  text NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  CHECK (ends_on BETWEEN starts_on AND starts_on + 60),
  FOREIGN KEY (school_id, district_id) REFERENCES public.schools (school_id, district_id)
);
CREATE INDEX school_events_day_idx ON public.school_events (district_id, ends_on);

-- What to call a day off, if the district has named it. The day is off because
-- it isn't in school_days. This table only says why.
CREATE TABLE public.days_off (
  district_id text NOT NULL REFERENCES public.districts (district_id),
  day         date NOT NULL,
  label       text NOT NULL CHECK (length(label) BETWEEN 1 AND 60),
  PRIMARY KEY (district_id, day)
);

ALTER TABLE public.schools
  ADD COLUMN passing_minutes smallint NOT NULL DEFAULT 5
    CHECK (passing_minutes BETWEEN 0 AND 30),
  ADD COLUMN lunch_minutes smallint NOT NULL DEFAULT 35
    CHECK (lunch_minutes BETWEEN 0 AND 90),
  -- Lunch follows this many classes: the second of the day, for example.
  ADD COLUMN lunch_after smallint NOT NULL DEFAULT 4
    CHECK (lunch_after BETWEEN 1 AND 12);
UPDATE public.schools SET lunch_after = 2 WHERE bell_schedule = 'odd_even';

-- Two classes can't share a room in the same period, from this year on.
CREATE UNIQUE INDEX classes_room_idx
  ON public.classes (school_id, school_year, period, lower(room))
  WHERE period IS NOT NULL AND room IS NOT NULL AND school_year >= '2026-2027';

-- For finding a class's students, such as when its period changes.
CREATE INDEX student_classes_class_idx ON public.student_classes (class_id);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.school_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.days_off ENABLE ROW LEVEL SECURITY;
