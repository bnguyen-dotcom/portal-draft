-- What a teacher gives with an assignment, and what students hand in.
ALTER TABLE public.assignments
  ADD COLUMN instructions text NOT NULL DEFAULT ''
    CHECK (length(instructions) <= 4000),
  -- [{"label": "Watch this", "url": "https://…"}]
  ADD COLUMN links jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(links) = 'array'),
  -- 'upload': students upload their work. 'online': they do it on another site
  -- and mark it done here. 'none': nothing to hand in here, such as a test.
  ADD COLUMN hand_in text NOT NULL DEFAULT 'upload'
    CHECK (hand_in IN ('upload', 'online', 'none'));
UPDATE public.assignments SET hand_in = 'none' WHERE title ~* '\m(quiz|test)\M';

-- One row for each student who has handed an assignment in.
CREATE TABLE public.assignment_submissions (
  assignment_id bigint NOT NULL
    REFERENCES public.assignments (assignment_id) ON DELETE CASCADE,
  student_uuid  uuid NOT NULL REFERENCES public.students (id),
  submitted_at  timestamptz NOT NULL DEFAULT now(),
  submitted_by  text NOT NULL,
  PRIMARY KEY (assignment_id, student_uuid)
);
CREATE INDEX assignment_submissions_student_idx
  ON public.assignment_submissions (student_uuid);

-- Lists the files. The files themselves are in S3.
CREATE TABLE public.assignment_files (
  file_id       uuid PRIMARY KEY,
  assignment_id bigint NOT NULL
    REFERENCES public.assignments (assignment_id) ON DELETE CASCADE,
  -- Whose work it is. Empty for a file from the teacher.
  student_uuid  uuid,
  file_name     text NOT NULL,
  content_type  text NOT NULL,
  size_bytes    bigint NOT NULL,
  uploaded_by   text NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (assignment_id, student_uuid)
    REFERENCES public.assignment_submissions (assignment_id, student_uuid)
    ON DELETE CASCADE
);
CREATE INDEX assignment_files_assignment_idx
  ON public.assignment_files (assignment_id, student_uuid);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.assignment_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignment_files ENABLE ROW LEVEL SECURITY;
