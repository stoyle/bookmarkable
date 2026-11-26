-- migrate:up
ALTER TABLE feed_subscriptions ADD COLUMN expired_item_keys bytea[] NOT NULL DEFAULT '{}';

-- migrate:down
ALTER TABLE feed_subscriptions DROP COLUMN expired_item_keys;
