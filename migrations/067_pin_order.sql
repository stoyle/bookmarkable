-- migrate:up
ALTER TABLE bookmarks ADD COLUMN pin_position integer CHECK (pin_position > 0);
DROP INDEX bookmarks_pinned;
CREATE INDEX bookmarks_pinned ON bookmarks (owner_id, pin_position NULLS FIRST, saved_at DESC, id)
  WHERE pinned AND trashed_at IS NULL;

-- migrate:down
DROP INDEX bookmarks_pinned;
ALTER TABLE bookmarks DROP COLUMN pin_position;
CREATE INDEX bookmarks_pinned ON bookmarks (owner_id, saved_at DESC, id)
  WHERE pinned AND trashed_at IS NULL;
