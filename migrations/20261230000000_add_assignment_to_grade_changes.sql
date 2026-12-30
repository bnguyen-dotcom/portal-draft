-- Titles can repeat or change, so a score's history also keeps the
-- assignment's id. It's null for grades and comments. No foreign key, because
-- the history outlives a deleted assignment.
ALTER TABLE public.grade_changes ADD COLUMN assignment_id bigint;
