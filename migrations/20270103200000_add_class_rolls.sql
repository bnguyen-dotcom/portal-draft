-- Who confirmed attendance for one class on a day. attendance_rolls is for a
-- whole grade, or for all of a teacher's students in a grade.
CREATE TABLE public.attendance_class_rolls (
  class_id bigint NOT NULL REFERENCES public.classes (class_id),
  day      date NOT NULL,
  saved_by text NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (class_id, day)
);
CREATE INDEX attendance_class_rolls_day_idx
  ON public.attendance_class_rolls (day);

-- No policies, so Amplify's public data API can't read or change it.
ALTER TABLE public.attendance_class_rolls ENABLE ROW LEVEL SECURITY;
