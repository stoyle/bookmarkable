-- migrate:up
ALTER TABLE bookmarks
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN trashed_at timestamptz;

CREATE INDEX bookmarks_trash_idx ON bookmarks (trashed_at) WHERE trashed_at IS NOT NULL;

-- migrate:down
DROP INDEX bookmarks_trash_idx;
ALTER TABLE bookmarks DROP COLUMN archived_at, DROP COLUMN trashed_at;
