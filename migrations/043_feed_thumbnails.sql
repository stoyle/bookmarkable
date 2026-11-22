-- migrate:up
ALTER TABLE feed_items ADD COLUMN thumbnail_url text;

-- Fetch the next feed response in full to populate images on existing items.
UPDATE feed_subscriptions
SET etag = NULL, last_modified = NULL, next_refresh_at = least(next_refresh_at, now());

-- migrate:down
ALTER TABLE feed_items DROP COLUMN thumbnail_url;
