-- Every change to a guardian, because a court order can depend on who could
-- see a student's records or pick them up, and since when.
CREATE TABLE public.guardian_changes (
  change_id    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- No reference, so the history stays if the guardian is removed.
  guardian_id  text NOT NULL,
  student_uuid uuid NOT NULL REFERENCES public.students (id),
  old_values   jsonb NOT NULL,
  new_values   jsonb, -- empty if they were removed
  reason       text,
  changed_by   text NOT NULL,
  changed_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX guardian_changes_idx
  ON public.guardian_changes (student_uuid, guardian_id, change_id);

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.guardian_changes ENABLE ROW LEVEL SECURITY;
