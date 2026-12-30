-- When a student left a class. Their grades and scores there stay. Null while
-- they're still in it.
ALTER TABLE public.student_classes ADD COLUMN left_on date;

-- The most students a class should have, if the school has set one.
ALTER TABLE public.classes
  ADD COLUMN seat_limit smallint CHECK (seat_limit BETWEEN 1 AND 100);

-- Every time an elementary student was given a teacher or moved to another.
-- The app only ever adds to it.
CREATE TABLE public.class_moves (
  move_id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_uuid    uuid NOT NULL REFERENCES public.students (id),
  -- Counts up from 1 for each student, so if two people move the same student
  -- at once, only the first is saved.
  move_number     integer NOT NULL,
  school_id       text NOT NULL REFERENCES public.schools (school_id),
  school_year     text NOT NULL,
  from_teacher_id uuid REFERENCES public.teachers (teacher_id),
  to_teacher_id   uuid NOT NULL REFERENCES public.teachers (teacher_id),
  moved_on        date NOT NULL,
  reason          text,
  user_id         text NOT NULL,
  moved_by        text NOT NULL,
  moved_at        timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_uuid, move_number)
);
CREATE INDEX class_moves_school_idx ON public.class_moves (school_id, move_id);

-- No policies, so Amplify's public data API can't read or change it.
ALTER TABLE public.class_moves ENABLE ROW LEVEL SECURITY;
