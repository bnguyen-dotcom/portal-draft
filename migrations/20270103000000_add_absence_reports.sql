-- Absences families tell the school about. They don't change attendance until
-- the school office has checked them.
CREATE TABLE public.absence_reports (
  report_id    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_uuid uuid NOT NULL REFERENCES public.students (id),
  reported_by  text NOT NULL REFERENCES public.portal_users (user_id),
  reported_at  timestamptz NOT NULL DEFAULT now(),
  first_day    date NOT NULL,
  last_day     date NOT NULL,
  part         text NOT NULL CHECK (part IN ('all_day', 'late', 'early', 'middle')),
  leaves_at    time, -- for leaving early, or for part of the day
  arrives_at   time, -- for arriving late, or coming back
  reason       text NOT NULL,
  note         text CHECK (length(note) <= 1000),
  status       text NOT NULL DEFAULT 'new' CHECK (status IN (
    'new', 'excused', 'unexcused', 'no_change', 'cancelled')),
  decided_by   text,
  -- The same moment as updated_at on the absences it saved.
  decided_at   timestamptz,
  reply        text CHECK (length(reply) <= 500),
  CHECK (last_day BETWEEN first_day AND first_day + 31),
  CHECK (part = 'all_day' OR first_day = last_day),
  CHECK ((part IN ('early', 'middle')) = (leaves_at IS NOT NULL)),
  CHECK ((part IN ('late', 'middle')) = (arrives_at IS NOT NULL))
);
CREATE INDEX absence_reports_student_idx
  ON public.absence_reports (student_uuid, first_day);
-- Also stops the same absence from being sent twice at once.
CREATE UNIQUE INDEX absence_reports_new_idx
  ON public.absence_reports (student_uuid, first_day) WHERE status = 'new';

-- Doctor's notes and the like. Only the sender and the office can open them.
CREATE TABLE public.absence_files (
  file_id      uuid PRIMARY KEY,
  report_id    uuid NOT NULL REFERENCES public.absence_reports (report_id),
  uploaded_by  text NOT NULL REFERENCES public.portal_users (user_id),
  file_name    text NOT NULL,
  content_type text NOT NULL,
  size_bytes   bigint NOT NULL
);
CREATE INDEX absence_files_report_idx ON public.absence_files (report_id);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.absence_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.absence_files ENABLE ROW LEVEL SECURITY;
