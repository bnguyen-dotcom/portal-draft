-- Who can sign in to the portal, and what each person and group can see.

-- Cognito checks passwords. Everything about access is decided here, so a
-- change takes effect on the person's next click.
CREATE TABLE public.portal_users (
  user_id     text PRIMARY KEY, -- Cognito's permanent ID ("sub")
  username    text NOT NULL,
  full_name   text,
  email       text,
  group_name  text CHECK (group_name IN ('admin', 'district', 'office', 'teacher')),
  is_active   boolean NOT NULL DEFAULT true,
  school_ids  text[] NOT NULL DEFAULT '{}', -- for the school office group
  teacher_ids uuid[] NOT NULL DEFAULT '{}', -- for the teacher group
  -- Exceptions to the group's settings, such as {"documents": true}.
  overrides   jsonb NOT NULL DEFAULT '{}',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- What each group can see and change. Anything missing uses the default in
-- app/lib/permissions.ts.
CREATE TABLE public.group_permissions (
  group_name text NOT NULL CHECK (group_name IN ('district', 'office', 'teacher')),
  permission text NOT NULL,
  allowed    boolean NOT NULL,
  updated_by text NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (group_name, permission)
);

-- Who opened or changed student records and settings. Rows have no foreign
-- keys, so the history outlives the people and students it mentions.
CREATE TABLE public.access_log (
  log_id       bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  logged_at    timestamptz NOT NULL DEFAULT now(),
  user_id      text NOT NULL,
  username     text NOT NULL,
  action       text NOT NULL,
  student_uuid uuid,
  detail       text
);
CREATE INDEX access_log_student_idx ON public.access_log (student_uuid, log_id);
CREATE INDEX access_log_user_idx ON public.access_log (user_id, log_id);

-- A teacher confirms attendance for their own students, not the whole grade.
ALTER TABLE public.attendance_rolls
  DROP CONSTRAINT attendance_rolls_pkey,
  ADD COLUMN teacher_id uuid REFERENCES public.teachers (teacher_id),
  ADD CONSTRAINT attendance_rolls_key
    UNIQUE NULLS NOT DISTINCT (school_id, grade_level, day, teacher_id);

-- No policies, so Amplify's public data API can't read or change these tables.
ALTER TABLE public.portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.access_log ENABLE ROW LEVEL SECURITY;
