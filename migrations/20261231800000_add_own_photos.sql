-- The picture someone chose for themselves. The file is in S3, under
-- users/<user_id>/photos/<photo_id>. Only they see it.
ALTER TABLE public.portal_users ADD COLUMN photo_id uuid;
