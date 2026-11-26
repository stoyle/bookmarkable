-- migrate:up
ALTER TABLE bookmarks
  ADD COLUMN added_via text CHECK (added_via IN ('link', 'bookmarklet', 'iphone', 'feed', 'import')),
  ADD COLUMN added_device text CHECK (added_device IN ('desktop', 'mobile')),
  ADD COLUMN added_feed_title text,
  ADD COLUMN imported_at timestamptz;

-- migrate:down
ALTER TABLE bookmarks DROP COLUMN imported_at, DROP COLUMN added_feed_title,
  DROP COLUMN added_device, DROP COLUMN added_via;
