-- migrate:up
ALTER TABLE bookmarks ADD COLUMN starred boolean NOT NULL DEFAULT false;
CREATE INDEX bookmarks_owner_starred_idx ON bookmarks (owner_id, saved_at DESC, id)
  WHERE starred AND trashed_at IS NULL;

-- migrate:down
DROP INDEX bookmarks_owner_starred_idx;
ALTER TABLE bookmarks DROP COLUMN starred;
