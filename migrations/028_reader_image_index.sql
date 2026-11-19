-- migrate:up
ALTER TABLE bookmark_versions ADD COLUMN reader_images text[];

-- migrate:down
ALTER TABLE bookmark_versions DROP COLUMN reader_images;
