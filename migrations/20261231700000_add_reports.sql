-- The charts on each person's own Reports dashboard.
CREATE TABLE public.saved_reports (
  saved_id   bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id    text NOT NULL REFERENCES public.portal_users (user_id) ON DELETE CASCADE,
  report     text NOT NULL,
  title      text NOT NULL CHECK (length(title) BETWEEN 1 AND 80),
  options    jsonb NOT NULL DEFAULT '{}' CHECK (jsonb_typeof(options) = 'object'),
  is_wide    boolean NOT NULL DEFAULT false,
  position   integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX saved_reports_user_idx ON public.saved_reports (user_id, position);

-- What state reports group students by, and what counselors follow.
CREATE TABLE public.student_details (
  student_uuid     uuid PRIMARY KEY REFERENCES public.students (id) ON DELETE CASCADE,
  ethnicity        text,
  english_learner  text CHECK (english_learner IN ('english_only', 'learner', 'reclassified')),
  reclassified_on  date,
  low_income       boolean,
  has_disability   boolean,
  counselor        text,
  fafsa_sent_on    date,
  pathway          text,
  pathway_done     boolean NOT NULL DEFAULT false
);

CREATE TABLE public.test_results (
  student_uuid uuid NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  test         text NOT NULL CHECK (test IN ('CAASPP', 'ELPAC', 'AP')),
  subject      text NOT NULL, -- 'English', 'Math', 'Overall' or an AP course
  school_year  text NOT NULL,
  score        numeric(6, 1) NOT NULL,
  level        smallint NOT NULL CHECK (level BETWEEN 1 AND 5),
  PRIMARY KEY (student_uuid, test, subject, school_year)
);

-- Totals for each graduating class. They're about students who have left.
CREATE TABLE public.cohort_results (
  school_id   text NOT NULL REFERENCES public.schools (school_id),
  school_year text NOT NULL,
  students    integer NOT NULL CHECK (students >= 0),
  on_track    integer NOT NULL CHECK (on_track BETWEEN 0 AND students),
  graduated   integer NOT NULL CHECK (graduated BETWEEN 0 AND students),
  dropped_out integer NOT NULL CHECK (dropped_out BETWEEN 0 AND students),
  PRIMARY KEY (school_id, school_year)
);

CREATE TABLE public.behavior_incidents (
  incident_id  bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_uuid uuid NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  school_id    text NOT NULL REFERENCES public.schools (school_id),
  day          date NOT NULL,
  period       smallint,
  place        text NOT NULL,
  kind         text NOT NULL,
  action       text NOT NULL CHECK (action IN ('referral', 'in_suspension', 'out_suspension'))
);
CREATE INDEX behavior_incidents_student_idx ON public.behavior_incidents (student_uuid);

CREATE TABLE public.interventions (
  intervention_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_uuid    uuid NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  kind            text NOT NULL,
  started_on      date NOT NULL,
  -- What it was meant to improve, as a percent: attendance, or a grade.
  before_value    numeric(5, 1) NOT NULL CHECK (before_value BETWEEN 0 AND 100),
  after_value     numeric(5, 1) CHECK (after_value BETWEEN 0 AND 100)
);
CREATE INDEX interventions_student_idx ON public.interventions (student_uuid);

CREATE TABLE public.course_requests (
  student_uuid uuid NOT NULL REFERENCES public.students (id) ON DELETE CASCADE,
  school_id    text NOT NULL REFERENCES public.schools (school_id),
  school_year  text NOT NULL,
  course_name  text NOT NULL,
  is_met       boolean NOT NULL DEFAULT false,
  PRIMARY KEY (student_uuid, school_year, course_name)
);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.saved_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.test_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cohort_results ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.behavior_incidents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.interventions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_requests ENABLE ROW LEVEL SECURITY;
