-- migrate:up
ALTER TABLE feed_items ADD COLUMN discussion_url text;

-- migrate:down
ALTER TABLE feed_items DROP COLUMN discussion_url;
