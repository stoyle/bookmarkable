-- migrate:up transaction:false
DROP INDEX CONCURRENTLY IF EXISTS bookmarks_owner_unread_idx;

-- migrate:down transaction:false
CREATE INDEX CONCURRENTLY bookmarks_owner_unread_idx ON bookmarks (owner_id, saved_at DESC, id)
  WHERE read_at IS NULL AND archived_at IS NULL AND trashed_at IS NULL;
