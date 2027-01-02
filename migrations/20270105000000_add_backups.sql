-- A backup holds every record and can replace every record, so being an admin
-- isn't enough. Only the main admin has this.
ALTER TABLE public.portal_users
  ADD COLUMN can_back_up boolean NOT NULL DEFAULT false;
-- The main admin of the live site, and of the preview site.
UPDATE public.portal_users SET can_back_up = true
WHERE username IN ('brandon-test', 'admin-test') AND group_name = 'admin';

-- Each time a backup replaced the data. Backups leave this table out.
CREATE TABLE public.restores (
  restore_id  uuid PRIMARY KEY,
  backup_at   timestamptz NOT NULL, -- when the backup was made
  started_by  text NOT NULL,
  started_at  timestamptz NOT NULL DEFAULT now(),
  -- Saved together with the data, so empty means that nothing changed.
  finished_at timestamptz,
  -- A copy of the data from just before is in storage.
  has_copy    boolean NOT NULL DEFAULT false
);

-- No policies, so Amplify's public data API can't read or change this table.
ALTER TABLE public.restores ENABLE ROW LEVEL SECURITY;
