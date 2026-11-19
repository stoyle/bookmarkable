-- migrate:up
ALTER TABLE bookmark_versions ADD COLUMN metadata jsonb;

-- migrate:down
ALTER TABLE bookmark_versions DROP COLUMN metadata;
