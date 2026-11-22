-- migrate:up
ALTER TABLE bookmarks
  DROP CONSTRAINT bookmarks_capture_state_check,
  ADD CONSTRAINT bookmarks_capture_state_check
    CHECK (capture_state IN ('live', 'pending', 'fetching', 'ready', 'unavailable')),
  ALTER COLUMN capture_state SET DEFAULT 'live',
  ADD COLUMN last_removed_version integer;

-- Clear automatic claims so a worker that already started cannot save its result.
WITH stopped AS (
  UPDATE bookmarks AS b SET capture_state = 'live', import_capture = false,
    claim_id = NULL, claimed_at = NULL
  FROM jobs AS j
  WHERE j.bookmark_id = b.id AND j.type = 'article_capture'
    AND j.source IN ('save', 'import') AND j.state IN ('queued', 'running')
    AND b.capture_state IN ('pending', 'fetching') AND b.latest_version IS NULL
  RETURNING j.id
)
UPDATE jobs AS j SET state = 'failed', claim_id = NULL, finished_at = now(),
  error_code = 'automatic_capture_retired'
FROM stopped WHERE j.id = stopped.id;

ALTER TABLE bookmark_highlights
  ADD COLUMN live_revision text,
  DROP CONSTRAINT bookmark_highlights_check,
  ADD CONSTRAINT bookmark_highlights_check CHECK (
    (version IS NULL AND live_revision IS NULL AND start_offset IS NULL AND end_offset IS NULL)
    OR (
      ((version IS NOT NULL AND live_revision IS NULL)
        OR (version IS NULL AND live_revision IS NOT NULL AND live_revision ~ '^[0-9a-f]{64}$'))
      AND start_offset IS NOT NULL AND end_offset IS NOT NULL
      AND start_offset >= 0 AND end_offset > start_offset
    )
  );

DROP INDEX bookmark_highlights_selection;
CREATE UNIQUE INDEX bookmark_highlights_selection ON bookmark_highlights
  (bookmark_id, version, live_revision, start_offset, end_offset, md5(quote)) NULLS NOT DISTINCT;

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Restore a pre-migration backup to revert live bookmarks.';
END $$;
