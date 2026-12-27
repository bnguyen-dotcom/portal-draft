-- One profile photo per student. The image itself is in S3.
CREATE TABLE public.student_photos (
  student_uuid uuid PRIMARY KEY,
  district_id  text NOT NULL,
  photo_id     uuid NOT NULL,
  uploaded_by  text NOT NULL,
  uploaded_at  timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (student_uuid, district_id) REFERENCES public.students (id, district_id)
);

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.student_photos ENABLE ROW LEVEL SECURITY;
