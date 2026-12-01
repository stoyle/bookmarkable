-- migrate:up transaction:false
CREATE INDEX CONCURRENTLY feed_items_unread_idx ON feed_items (feed_id)
  WHERE read_at IS NULL;

-- migrate:down transaction:false
DROP INDEX CONCURRENTLY IF EXISTS feed_items_unread_idx;
