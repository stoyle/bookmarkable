-- migrate:up
ALTER TABLE collections ADD COLUMN sort_position integer CHECK (sort_position > 0);

-- migrate:down
ALTER TABLE collections DROP COLUMN sort_position;
