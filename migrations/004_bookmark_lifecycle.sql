ALTER TABLE bookmarks
  ADD COLUMN archived_at timestamptz,
  ADD COLUMN trashed_at timestamptz;

CREATE INDEX bookmarks_trash_idx ON bookmarks (trashed_at) WHERE trashed_at IS NOT NULL;
