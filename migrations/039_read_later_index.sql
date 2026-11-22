-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY bookmarks_owner_read_later_idx ON bookmarks (owner_id, saved_at DESC, id)
  WHERE read_at IS NULL AND trashed_at IS NULL;

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY IF EXISTS bookmarks_owner_read_later_idx;
