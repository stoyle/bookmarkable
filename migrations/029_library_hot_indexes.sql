-- migrate:up
CREATE INDEX bookmarks_owner_unread_idx ON bookmarks (owner_id, saved_at DESC, id)
  WHERE read_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL;

CREATE INDEX jobs_owner_active_import_idx ON jobs (owner_id, bookmark_id)
  WHERE type = 'article_capture' AND source = 'import' AND state IN ('queued', 'running');

CREATE INDEX jobs_owner_capture_failure_idx ON jobs
  (owner_id, bookmark_id, finished_at DESC NULLS LAST, created_at DESC, id)
  INCLUDE (error_code) WHERE type = 'article_capture' AND state = 'failed';

-- migrate:down
DROP INDEX jobs_owner_capture_failure_idx;
DROP INDEX jobs_owner_active_import_idx;
DROP INDEX bookmarks_owner_unread_idx;
