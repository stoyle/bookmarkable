-- migrate:up
ALTER TABLE feed_subscriptions
  ADD COLUMN description text,
  ADD COLUMN website_url text,
  ADD COLUMN icon_url text;

ALTER TABLE feed_items
  ADD COLUMN byline text,
  ADD COLUMN discussion_count integer CHECK (discussion_count >= 0),
  ADD COLUMN topics text[] NOT NULL DEFAULT '{}';

-- migrate:down
ALTER TABLE feed_items
  DROP COLUMN topics, DROP COLUMN discussion_count, DROP COLUMN byline;
ALTER TABLE feed_subscriptions
  DROP COLUMN icon_url, DROP COLUMN website_url, DROP COLUMN description;
