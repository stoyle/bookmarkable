-- migrate:up
ALTER TABLE reading_progress
  DROP CONSTRAINT reading_progress_version_check,
  ADD CONSTRAINT reading_progress_version_check
    CHECK (version > 0 OR (version = 0 AND layout = 'reader'));

-- migrate:down
DELETE FROM reading_progress WHERE version = 0;
ALTER TABLE reading_progress
  DROP CONSTRAINT reading_progress_version_check,
  ADD CONSTRAINT reading_progress_version_check CHECK (version > 0);
