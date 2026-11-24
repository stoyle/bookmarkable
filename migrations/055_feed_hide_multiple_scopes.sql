-- migrate:up
ALTER TABLE feed_hide_rules ADD COLUMN feed_ids uuid[], ADD COLUMN folder_ids uuid[];
UPDATE feed_hide_rules SET
  feed_ids = CASE WHEN feed_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[feed_id] END,
  folder_ids = CASE WHEN folder_id IS NULL THEN '{}'::uuid[] ELSE ARRAY[folder_id] END
WHERE feed_id IS NOT NULL OR folder_id IS NOT NULL;
ALTER TABLE feed_hide_rules ADD CHECK (
  (feed_ids IS NULL AND folder_ids IS NULL) OR
  (feed_ids IS NOT NULL AND folder_ids IS NOT NULL AND cardinality(feed_ids) + cardinality(folder_ids) > 0)
);

CREATE OR REPLACE VIEW feed_item_hides WITH (security_invoker = true) AS
SELECT item.id AS item_id, r.name
FROM feed_hide_rules r
-- Keep the title and summary searches separate so each can use its GIN index.
CROSS JOIN LATERAL (
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_ids IS NULL OR cardinality(r.folder_ids) > 0 OR feed_id = ANY(r.feed_ids))
    AND NOT keep_visible AND (r.title_only OR r.boolean_query IS NULL) AND hide_title @@ coalesce(r.boolean_query, r.query)
  UNION
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_ids IS NULL OR cardinality(r.folder_ids) > 0 OR feed_id = ANY(r.feed_ids))
    AND NOT r.title_only
    AND NOT keep_visible AND r.boolean_query IS NULL AND hide_summary @@ r.query
  UNION
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_ids IS NULL OR cardinality(r.folder_ids) > 0 OR feed_id = ANY(r.feed_ids))
    AND NOT r.title_only
    AND NOT keep_visible AND hide_text @@ r.boolean_query
) item
JOIN feed_subscriptions f ON f.id = item.feed_id AND f.owner_id = r.owner_id
  AND (r.feed_ids IS NULL OR f.id = ANY(r.feed_ids) OR f.folder_id = ANY(r.folder_ids))
WHERE r.owner_id = library_user_id()
  AND r.enabled AND (r.expires_at IS NULL OR r.expires_at > now());

ALTER TABLE feed_hide_rules DROP COLUMN feed_id, DROP COLUMN folder_id;

-- migrate:down
DO $$
BEGIN
  IF EXISTS (SELECT FROM feed_hide_rules WHERE cardinality(feed_ids) + cardinality(folder_ids) > 1) THEN
    RAISE EXCEPTION 'Single-scope rules cannot represent saved multi-scope rules';
  END IF;
  IF EXISTS (
    SELECT FROM feed_hide_rules r
    WHERE (r.feed_ids[1] IS NOT NULL AND NOT EXISTS (
      SELECT FROM feed_subscriptions f WHERE f.id = r.feed_ids[1] AND f.owner_id = r.owner_id))
      OR (r.folder_ids[1] IS NOT NULL AND NOT EXISTS (
      SELECT FROM feed_folders f WHERE f.id = r.folder_ids[1] AND f.owner_id = r.owner_id))
  ) THEN
    RAISE EXCEPTION 'Remove unavailable rule destinations before rolling back';
  END IF;
END
$$;
ALTER TABLE feed_hide_rules ADD COLUMN feed_id uuid, ADD COLUMN folder_id uuid;
UPDATE feed_hide_rules SET feed_id = feed_ids[1], folder_id = folder_ids[1];
ALTER TABLE feed_hide_rules
  ADD CHECK (feed_id IS NULL OR folder_id IS NULL),
  ADD FOREIGN KEY (owner_id, feed_id) REFERENCES feed_subscriptions(owner_id, id) ON DELETE CASCADE,
  ADD FOREIGN KEY (owner_id, folder_id) REFERENCES feed_folders(owner_id, id) ON DELETE CASCADE;

CREATE OR REPLACE VIEW feed_item_hides WITH (security_invoker = true) AS
SELECT item.id AS item_id, r.name
FROM feed_hide_rules r
-- Keep the title and summary searches separate so each can use its GIN index.
CROSS JOIN LATERAL (
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_id IS NULL OR feed_id = r.feed_id) AND NOT keep_visible AND (r.title_only OR r.boolean_query IS NULL) AND hide_title @@ coalesce(r.boolean_query, r.query)
  UNION
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_id IS NULL OR feed_id = r.feed_id) AND NOT r.title_only
    AND NOT keep_visible AND r.boolean_query IS NULL AND hide_summary @@ r.query
  UNION
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_id IS NULL OR feed_id = r.feed_id) AND NOT r.title_only
    AND NOT keep_visible AND hide_text @@ r.boolean_query
) item
JOIN feed_subscriptions f ON f.id = item.feed_id AND f.owner_id = r.owner_id
  AND (r.folder_id IS NULL OR r.folder_id = f.folder_id)
WHERE r.owner_id = library_user_id()
  AND r.enabled AND (r.expires_at IS NULL OR r.expires_at > now());

ALTER TABLE feed_hide_rules DROP COLUMN feed_ids, DROP COLUMN folder_ids;
