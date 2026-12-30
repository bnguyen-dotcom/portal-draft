-- A teacher's comment on a student's term in a class, shown on report cards.
-- Changes are logged in grade_changes.
CREATE TABLE public.grade_comments (
  class_id     bigint NOT NULL,
  student_uuid uuid NOT NULL,
  term         text NOT NULL CHECK (term IN ('fall', 'spring')),
  comment      text NOT NULL CHECK (length(comment) BETWEEN 1 AND 500),
  updated_by   text NOT NULL,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (student_uuid, class_id, term),
  FOREIGN KEY (class_id) REFERENCES public.classes (class_id),
  FOREIGN KEY (student_uuid) REFERENCES public.students (id)
);
CREATE INDEX grade_comments_class_idx ON public.grade_comments (class_id, term);

-- No policies, so Amplify's public data API can't read or change it.
ALTER TABLE public.grade_comments ENABLE ROW LEVEL SECURITY;
