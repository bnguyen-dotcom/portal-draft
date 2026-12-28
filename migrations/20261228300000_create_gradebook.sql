-- Assignments and scores, when each term's grades close, and a history of
-- every change to a grade.

-- Teachers can enter a term's grades from its first day until closes_on. Final
-- grades follow the spring term. With no row here, teachers can't enter any.
CREATE TABLE public.grading_periods (
  district_id text NOT NULL REFERENCES public.districts (district_id),
  school_year text NOT NULL,
  term        text NOT NULL CHECK (term IN ('fall', 'spring')),
  from_day    date NOT NULL,
  to_day      date NOT NULL,
  closes_on   date NOT NULL,
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (district_id, school_year, term),
  CHECK (from_day <= to_day AND to_day <= closes_on)
);

-- Start with this year's calendar: four weeks after fall ends, because of the
-- winter vacation, and two weeks after spring ends. Admins can change these.
INSERT INTO public.grading_periods
  (district_id, school_year, term, from_day, to_day, closes_on)
SELECT district_id, school_year, term, min(day), max(day),
  max(day) + CASE term WHEN 'fall' THEN 28 ELSE 14 END
FROM (
  SELECT district_id, school_year, day,
    CASE WHEN extract(month FROM day) >= 7 THEN 'fall' ELSE 'spring' END AS term
  FROM public.school_days
  WHERE school_year = (SELECT max(school_year) FROM public.classes)
) days
GROUP BY district_id, school_year, term;

CREATE TABLE public.assignments (
  assignment_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  class_id      bigint NOT NULL REFERENCES public.classes (class_id),
  term          text NOT NULL CHECK (term IN ('fall', 'spring')),
  title         text NOT NULL,
  points        numeric(6, 1) NOT NULL CHECK (points > 0), -- 4 if graded 1 to 4
  due_on        date NOT NULL,
  updated_by    text NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX assignments_class_idx ON public.assignments (class_id, term, due_on);

-- No row means it isn't graded yet.
CREATE TABLE public.assignment_scores (
  assignment_id bigint NOT NULL
    REFERENCES public.assignments (assignment_id) ON DELETE CASCADE,
  student_uuid  uuid NOT NULL REFERENCES public.students (id),
  score         numeric(6, 1) CHECK (score >= 0),
  status        text CHECK (status IN ('missing', 'excused')),
  PRIMARY KEY (assignment_id, student_uuid),
  CHECK ((score IS NULL) <> (status IS NULL))
);
CREATE INDEX assignment_scores_student_idx
  ON public.assignment_scores (student_uuid);

-- Every change to a grade or score. No foreign keys, so the history outlives
-- what it describes. The app only ever adds to it.
CREATE TABLE public.grade_changes (
  change_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  changed_at   timestamptz NOT NULL DEFAULT now(),
  class_id     bigint NOT NULL,
  student_uuid uuid NOT NULL,
  item         text NOT NULL, -- 'Fall grade', or the assignment's title
  old_value    text,
  new_value    text,
  reason       text, -- required for corrections
  user_id      text NOT NULL,
  changed_by   text NOT NULL
);
CREATE INDEX grade_changes_student_idx
  ON public.grade_changes (class_id, student_uuid, change_id);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.grading_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_scores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.grade_changes ENABLE ROW LEVEL SECURITY;
