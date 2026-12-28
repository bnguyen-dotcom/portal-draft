-- Accounts for students and their parents.

ALTER TABLE public.portal_users
  DROP CONSTRAINT portal_users_group_name_check,
  ADD CONSTRAINT portal_users_group_name_check CHECK (group_name IN
    ('admin', 'district', 'office', 'teacher', 'student', 'parent')),
  -- For the student group: their own record.
  ADD COLUMN student_ids uuid[] NOT NULL DEFAULT '{}',
  -- For the parent group: their entry in guardians, one for each child. They
  -- only see a child while that entry's can_view_records is true.
  ADD COLUMN guardian_ids text[] NOT NULL DEFAULT '{}';

ALTER TABLE public.group_permissions
  DROP CONSTRAINT group_permissions_group_name_check,
  ADD CONSTRAINT group_permissions_group_name_check CHECK (group_name IN
    ('district', 'office', 'teacher', 'student', 'parent'));
