-- How far ahead someone's calendar announces what's coming, such as 1 week.
ALTER TABLE public.portal_users
  ADD COLUMN notice_count smallint NOT NULL DEFAULT 1
    CHECK (notice_count BETWEEN 1 AND 99),
  ADD COLUMN notice_unit text NOT NULL DEFAULT 'weeks'
    CHECK (notice_unit IN ('days', 'weeks', 'months'));
