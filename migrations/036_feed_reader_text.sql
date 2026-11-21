-- migrate:up
ALTER TABLE feed_items ADD COLUMN reader_text text NOT NULL DEFAULT '';

-- Fetch the next feed response in full to populate existing items.
UPDATE feed_subscriptions
SET etag = NULL, last_modified = NULL, next_refresh_at = least(next_refresh_at, now());

-- migrate:down
ALTER TABLE feed_items DROP COLUMN reader_text;
