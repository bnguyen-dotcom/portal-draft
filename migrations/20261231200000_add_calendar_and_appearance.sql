-- How each person's portal looks. Empty means the defaults in app/lib/look.ts.
-- Birthdays are "MM-DD", without a year. Students' come from their record.
ALTER TABLE public.portal_users
  ADD COLUMN look jsonb NOT NULL DEFAULT '{}',
  ADD COLUMN birthday text
    CHECK (birthday ~ '^(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])$');

-- With 'odd_even', periods 1, 3, 5 and 2, 4, 6 take turns, one school day
-- each, starting with the odd ones on the first day of the school year.
ALTER TABLE public.schools
  ADD COLUMN bell_schedule text NOT NULL DEFAULT 'daily'
    CHECK (bell_schedule IN ('daily', 'odd_even')),
  ADD COLUMN first_class_at time NOT NULL DEFAULT '08:00',
  ADD COLUMN class_minutes smallint NOT NULL DEFAULT 55
    CHECK (class_minutes BETWEEN 20 AND 180);
