-- migrate:up
ALTER TABLE reading_progress DROP CONSTRAINT reading_progress_pkey;
ALTER TABLE reading_progress DROP CONSTRAINT reading_progress_offset_px_check;
ALTER TABLE reading_progress DROP COLUMN singleton,
  ADD COLUMN layout text NOT NULL DEFAULT 'reader' CHECK (layout IN ('reader', 'original')),
  ADD COLUMN extent_px integer CHECK (extent_px BETWEEN 0 AND 10000000),
  ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now(),
  ADD CHECK (offset_px BETWEEN 0 AND 10000000),
  ADD PRIMARY KEY (bookmark_id, version, layout);

-- migrate:down
DELETE FROM reading_progress WHERE layout <> 'reader' OR offset_px < 120;
DELETE FROM reading_progress WHERE ctid <> (
  SELECT ctid FROM reading_progress ORDER BY updated_at DESC LIMIT 1
);
ALTER TABLE reading_progress DROP CONSTRAINT reading_progress_pkey;
ALTER TABLE reading_progress DROP CONSTRAINT reading_progress_offset_px_check;
ALTER TABLE reading_progress DROP COLUMN layout, DROP COLUMN extent_px, DROP COLUMN updated_at,
  ADD COLUMN singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  ADD CHECK (offset_px BETWEEN 120 AND 10000000);
