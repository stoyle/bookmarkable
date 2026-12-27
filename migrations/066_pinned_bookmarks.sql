-- migrate:up
CREATE INDEX bookmarks_pinned ON bookmarks (owner_id, saved_at DESC, id)
  WHERE pinned AND trashed_at IS NULL;

-- migrate:down
DROP INDEX bookmarks_pinned;
