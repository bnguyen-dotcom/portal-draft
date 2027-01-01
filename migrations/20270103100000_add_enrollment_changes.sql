-- Every correction to an enrollment, because school funding depends on them.
CREATE TABLE public.enrollment_changes (
  change_id     bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- No reference, so the history stays if the enrollment is removed.
  enrollment_id text NOT NULL,
  student_uuid  uuid NOT NULL REFERENCES public.students (id),
  old_values    jsonb NOT NULL,
  new_values    jsonb, -- empty if it was removed
  -- The classes that ended with the enrollment, to open again if it reopens.
  class_ids     bigint[] NOT NULL DEFAULT '{}',
  changed_by    text NOT NULL,
  changed_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX enrollment_changes_idx
  ON public.enrollment_changes (enrollment_id, change_id);

-- A day in two enrollments would be counted twice. This waits for the end of
-- the transaction, because the new school year ends and adds them together.
CREATE FUNCTION public.check_enrollment_overlap() RETURNS trigger AS $$
BEGIN
  -- One at a time for each student, so two people can't add one at once.
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.student_uuid::text, 0));
  IF EXISTS (
    SELECT 1 FROM public.enrollments a
    JOIN public.enrollments b ON b.student_uuid = a.student_uuid
      AND b.enrollment_id <> a.enrollment_id
      AND b.entry_date <= coalesce(a.exit_date, 'infinity')
      AND a.entry_date <= coalesce(b.exit_date, 'infinity')
    WHERE a.enrollment_id = NEW.enrollment_id
  ) THEN
    RAISE EXCEPTION 'enrollments overlap' USING ERRCODE = '23P01';
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER enrollments_overlap
  AFTER INSERT OR UPDATE OF student_uuid, entry_date, exit_date
  ON public.enrollments DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION public.check_enrollment_overlap();

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.enrollment_changes ENABLE ROW LEVEL SECURITY;
