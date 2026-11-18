-- migrate:up
ALTER TABLE bookmarks ADD COLUMN thumbnail_url text;

-- migrate:down
ALTER TABLE bookmarks DROP COLUMN thumbnail_url;
