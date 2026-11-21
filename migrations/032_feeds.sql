-- migrate:up
CREATE TABLE feed_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT library_user_id() REFERENCES app_users(id) ON DELETE CASCADE,
  url text NOT NULL,
  title text NOT NULL DEFAULT '',
  effective_url text,
  etag text,
  last_modified text,
  refreshed_at timestamptz,
  next_refresh_at timestamptz NOT NULL DEFAULT now(),
  refresh_error text,
  UNIQUE (owner_id, url)
);
CREATE INDEX feed_subscriptions_due_idx ON feed_subscriptions (owner_id, next_refresh_at, id);

CREATE TABLE feed_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  feed_id uuid NOT NULL REFERENCES feed_subscriptions(id) ON DELETE CASCADE,
  item_key bytea NOT NULL,
  url text NOT NULL,
  url_digest bytea NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  published_at timestamptz,
  discovered_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  UNIQUE (feed_id, item_key)
);
CREATE INDEX feed_items_order_idx ON feed_items (feed_id, (coalesce(published_at, discovered_at)) DESC, id DESC);

ALTER TABLE feed_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE feed_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_feeds ON feed_subscriptions TO bookmarkable_library USING (owner_id = library_user_id());
CREATE POLICY private_feed_items ON feed_items TO bookmarkable_library
  USING (EXISTS (SELECT FROM feed_subscriptions WHERE id = feed_id));
GRANT SELECT, INSERT, UPDATE, DELETE ON feed_subscriptions, feed_items TO bookmarkable_library;

-- migrate:down
DROP TABLE feed_items;
DROP TABLE feed_subscriptions;
