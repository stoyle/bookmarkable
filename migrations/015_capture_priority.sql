-- migrate:up
ALTER TABLE jobs ADD COLUMN requested_at timestamptz;

-- migrate:down
ALTER TABLE jobs DROP COLUMN requested_at;
