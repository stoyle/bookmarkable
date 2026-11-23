-- migrate:up
ALTER TABLE feed_subscriptions ADD COLUMN last_attempted_at timestamptz;
UPDATE feed_subscriptions
SET last_attempted_at = next_refresh_at - interval '15 minutes'
WHERE refreshed_at IS NOT NULL OR refresh_error IS NOT NULL;

-- migrate:down
ALTER TABLE feed_subscriptions DROP COLUMN last_attempted_at;
