-- Times entered row by row, such as a period, recess or lunch. A row is
-- {period, label, start, end, from, to}: either a period number or a label,
-- "HH:MM" times, and the grades it's for, or nulls for all of them.
ALTER TABLE public.schools
  -- 'simple' works times out from first_class_at, class_minutes and so on.
  ADD COLUMN bell_source text NOT NULL DEFAULT 'simple'
    CHECK (bell_source IN ('simple', 'rows')),
  ADD COLUMN period_rows jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(period_rows) = 'array'),
  -- The day in elementary grades, which have no periods.
  ADD COLUMN day_rows jsonb NOT NULL DEFAULT '[]'
    CHECK (jsonb_typeof(day_rows) = 'array');
