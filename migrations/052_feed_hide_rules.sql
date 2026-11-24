-- migrate:up
CREATE FUNCTION feed_hide_words(text) RETURNS text
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN regexp_replace(lower(normalize($1, NFKC)), '[^[:alnum:]]+', ' ', 'g');

CREATE FUNCTION feed_hide_query(text[]) RETURNS tsquery
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
RETURN (
  SELECT coalesce(string_agg(query::text, ' | '), '')::tsquery
  FROM (
    SELECT phraseto_tsquery('simple', feed_hide_words(term)) AS query
    FROM unnest($1) AS term
  ) AS terms
  WHERE numnode(query) > 0
);

ALTER TABLE feed_subscriptions ADD CONSTRAINT feed_subscription_owner_id UNIQUE (owner_id, id);
ALTER TABLE feed_items
  ADD COLUMN keep_visible boolean NOT NULL DEFAULT false,
  ADD COLUMN hide_title tsvector GENERATED ALWAYS AS (to_tsvector('simple', feed_hide_words(title))) STORED,
  ADD COLUMN hide_summary tsvector GENERATED ALWAYS AS (to_tsvector('simple', feed_hide_words(summary))) STORED;
CREATE INDEX feed_hide_title_idx ON feed_items USING gin (hide_title);
CREATE INDEX feed_hide_summary_idx ON feed_items USING gin (hide_summary);

CREATE TABLE feed_hide_rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT library_user_id() REFERENCES app_users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 100),
  terms text[] NOT NULL CHECK (cardinality(terms) BETWEEN 1 AND 12),
  query tsquery GENERATED ALWAYS AS (feed_hide_query(terms)) STORED,
  title_only boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  feed_id uuid,
  folder_id uuid,
  expires_on date,
  expires_at timestamptz,
  CHECK (feed_id IS NULL OR folder_id IS NULL),
  CHECK ((expires_on IS NULL) = (expires_at IS NULL)),
  FOREIGN KEY (owner_id, feed_id) REFERENCES feed_subscriptions(owner_id, id) ON DELETE CASCADE,
  FOREIGN KEY (owner_id, folder_id) REFERENCES feed_folders(owner_id, id) ON DELETE CASCADE
);
CREATE INDEX feed_hide_rules_owner_idx ON feed_hide_rules (owner_id);
ALTER TABLE feed_hide_rules ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_feed_hide_rules ON feed_hide_rules TO bookmarkable_library
  USING (owner_id = library_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON feed_hide_rules TO bookmarkable_library;

CREATE VIEW feed_item_hides WITH (security_invoker = true) AS
SELECT i.id AS item_id, r.name
FROM feed_hide_rules r
JOIN feed_subscriptions f ON f.owner_id = r.owner_id
  AND (r.feed_id IS NULL OR r.feed_id = f.id)
  AND (r.folder_id IS NULL OR r.folder_id = f.folder_id)
JOIN feed_items i ON i.feed_id = f.id AND NOT i.keep_visible
  AND (i.hide_title @@ r.query OR (NOT r.title_only AND i.hide_summary @@ r.query))
WHERE r.owner_id = library_user_id()
  AND r.enabled AND (r.expires_at IS NULL OR r.expires_at > now());
GRANT SELECT ON feed_item_hides TO bookmarkable_library;

-- migrate:down
DROP VIEW feed_item_hides;
DROP TABLE feed_hide_rules;
ALTER TABLE feed_items DROP COLUMN hide_title, DROP COLUMN hide_summary, DROP COLUMN keep_visible;
ALTER TABLE feed_subscriptions DROP CONSTRAINT feed_subscription_owner_id;
DROP FUNCTION feed_hide_query(text[]);
DROP FUNCTION feed_hide_words(text);
