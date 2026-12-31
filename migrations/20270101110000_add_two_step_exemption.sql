-- Lets chosen people sign in without two-step sign-in, though their group
-- needs it.
ALTER TABLE public.portal_users
  ADD COLUMN skips_two_step boolean NOT NULL DEFAULT false;
