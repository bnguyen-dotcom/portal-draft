-- Middle and high school students change one class at a time, so a move can
-- also name the classes. to_class_id is null if they dropped a class without
-- another, and from_class_id if they had none.
ALTER TABLE public.class_moves
  ADD COLUMN from_class_id bigint REFERENCES public.classes (class_id),
  ADD COLUMN to_class_id bigint REFERENCES public.classes (class_id),
  ALTER COLUMN to_teacher_id DROP NOT NULL,
  ADD CHECK (to_teacher_id IS NOT NULL OR from_class_id IS NOT NULL);
