-- migrate:up
ALTER TABLE bookmarks ADD COLUMN original_html text;

-- migrate:down
ALTER TABLE bookmarks DROP COLUMN original_html;
