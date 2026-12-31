-- Which of next year's classes each student is in, and publishing the plan.
ALTER TABLE public.year_plans
  ADD COLUMN first_day date,
  ADD COLUMN last_day date,
  -- From then on, teachers and families can see next year's classes.
  ADD COLUMN published_at timestamptz,
  ADD COLUMN published_by text,
  -- When the plan became the portal's current school year.
  ADD COLUMN switched_at timestamptz,
  ADD COLUMN switched_by text,
  ADD CHECK (last_day > first_day),
  ADD CHECK (published_at IS NULL OR first_day IS NOT NULL),
  ADD CHECK (switched_at IS NULL OR published_at IS NOT NULL);

-- The period, or 0 for elementary classrooms, which last all day.
ALTER TABLE public.planned_classes
  ADD COLUMN slot smallint NOT NULL GENERATED ALWAYS AS (coalesce(period, 0)) STORED,
  ADD UNIQUE (planned_id, slot);

-- The key keeps a student from being in two classes at once, even when a
-- class moves to another period.
CREATE TABLE public.planned_places (
  student_uuid uuid NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  school_year  text NOT NULL,
  slot         smallint NOT NULL,
  planned_id   bigint NOT NULL,
  placed_by    text NOT NULL,
  placed_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_uuid, school_year, slot),
  FOREIGN KEY (planned_id, slot)
    REFERENCES public.planned_classes (planned_id, slot)
    ON UPDATE CASCADE ON DELETE CASCADE
);
CREATE INDEX planned_places_class_idx ON public.planned_places (planned_id);

-- No policies, so Amplify's public data API can't read or change it.
ALTER TABLE public.planned_places ENABLE ROW LEVEL SECURITY;
