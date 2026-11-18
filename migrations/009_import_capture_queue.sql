-- migrate:up
ALTER TABLE bookmarks
  ADD COLUMN import_capture boolean NOT NULL DEFAULT false,
  ADD COLUMN import_attempted_at timestamptz;

CREATE INDEX bookmarks_pending_import_idx
  ON bookmarks (saved_at, id)
  WHERE import_capture AND trashed_at IS NULL AND capture_state = 'pending';
CREATE INDEX bookmarks_recent_import_idx
  ON bookmarks (import_attempted_at)
  WHERE import_attempted_at IS NOT NULL;
CREATE INDEX bookmarks_recent_import_domain_idx
  ON bookmarks (domain, import_attempted_at)
  WHERE import_attempted_at IS NOT NULL;

-- migrate:down
DROP INDEX bookmarks_recent_import_domain_idx;
DROP INDEX bookmarks_recent_import_idx;
DROP INDEX bookmarks_pending_import_idx;
ALTER TABLE bookmarks DROP COLUMN import_attempted_at, DROP COLUMN import_capture;
