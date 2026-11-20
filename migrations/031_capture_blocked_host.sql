-- migrate:up
ALTER TABLE jobs ADD COLUMN blocked_host text;

-- migrate:down
ALTER TABLE jobs DROP COLUMN blocked_host;
