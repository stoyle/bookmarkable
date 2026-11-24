-- migrate:up
ALTER TABLE feed_subscriptions ADD COLUMN last_checked_at timestamptz;
UPDATE feed_subscriptions
SET last_checked_at = CASE
  WHEN refresh_error IS NOT NULL THEN coalesce(last_attempted_at, refreshed_at)
  ELSE refreshed_at
END
WHERE refreshed_at IS NOT NULL OR refresh_error IS NOT NULL;

-- migrate:down
ALTER TABLE feed_subscriptions DROP COLUMN last_checked_at;
