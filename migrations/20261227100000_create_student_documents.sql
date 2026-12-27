-- Lists the files attached to each student. The files themselves are in S3.
CREATE TABLE public.student_documents (
  document_id  uuid PRIMARY KEY,
  district_id  text NOT NULL,
  student_uuid uuid NOT NULL,
  file_name    text NOT NULL,
  content_type text NOT NULL,
  size_bytes   bigint NOT NULL,
  uploaded_by  text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (student_uuid, district_id) REFERENCES public.students (id, district_id)
);
CREATE INDEX student_documents_student_idx ON public.student_documents (student_uuid);

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.student_documents ENABLE ROW LEVEL SECURITY;
