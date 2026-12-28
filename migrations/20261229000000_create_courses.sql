-- What a transcript says about each high school course. Classes match by name.
CREATE TABLE public.courses (
  district_id text NOT NULL REFERENCES public.districts (district_id),
  course_name text NOT NULL,
  subject     text NOT NULL,
  is_ap       boolean NOT NULL DEFAULT false, -- worth a point more, if weighted
  ag_category text CHECK (ag_category IN ('A', 'B', 'C', 'D', 'E', 'F', 'G')),
  PRIMARY KEY (district_id, course_name)
);

-- The University of California approves A-G courses school by school, so these
-- are typical categories for the sample courses, not approved ones.
INSERT INTO public.courses
  (district_id, course_name, subject, is_ap, ag_category)
SELECT d.district_id, v.name, v.subject, v.name LIKE 'AP %', v.ag
FROM public.districts d, (VALUES
  ('World History', 'Social science', 'A'),
  ('US History', 'Social science', 'A'),
  ('AP US History', 'Social science', 'A'),
  ('Government and Economics', 'Social science', 'A'),
  ('World Geography', 'Social science', 'G'),
  ('Psychology', 'Social science', 'G'),
  ('English 9', 'English', 'B'),
  ('English 10', 'English', 'B'),
  ('English 11', 'English', 'B'),
  ('English 12', 'English', 'B'),
  ('AP English Language', 'English', 'B'),
  ('AP English Literature', 'English', 'B'),
  ('Algebra 1', 'Mathematics', 'C'),
  ('Geometry', 'Mathematics', 'C'),
  ('Algebra 2', 'Mathematics', 'C'),
  ('Precalculus', 'Mathematics', 'C'),
  ('Statistics', 'Mathematics', 'C'),
  ('AP Calculus AB', 'Mathematics', 'C'),
  ('Biology', 'Science', 'D'),
  ('Chemistry', 'Science', 'D'),
  ('Physics', 'Science', 'D'),
  ('Environmental Science', 'Science', 'D'),
  ('Anatomy and Physiology', 'Science', 'D'),
  ('AP Biology', 'Science', 'D'),
  ('Forensic Science', 'Science', 'G'),
  ('Spanish 1', 'World language', 'E'),
  ('Spanish 2', 'World language', 'E'),
  ('Spanish 3', 'World language', 'E'),
  ('French 1', 'World language', 'E'),
  ('French 2', 'World language', 'E'),
  ('Art 1', 'Visual and performing arts', 'F'),
  ('Choir', 'Visual and performing arts', 'F'),
  ('Concert Band', 'Visual and performing arts', 'F'),
  ('Theater Arts', 'Visual and performing arts', 'F'),
  ('Photography', 'Visual and performing arts', 'F'),
  ('Graphic Design', 'Visual and performing arts', 'F'),
  ('Health and Physical Education', 'Physical education', NULL),
  ('Physical Education', 'Physical education', NULL),
  ('Computer Science', 'Elective', 'G'),
  ('Business Management', 'Elective', 'G'),
  ('Culinary Arts', 'Elective', NULL)
) v (name, subject, ag);

-- No policies, so Amplify's public data API can't read or change it.
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
