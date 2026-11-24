-- migrate:up
CREATE OR REPLACE VIEW feed_item_hides WITH (security_invoker = true) AS
SELECT item.id AS item_id, r.name
FROM feed_hide_rules r
-- Keep the title and summary searches separate so each can use its GIN index.
CROSS JOIN LATERAL (
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_id IS NULL OR feed_id = r.feed_id) AND NOT keep_visible AND hide_title @@ r.query
  UNION
  SELECT id, feed_id FROM feed_items
  WHERE (r.feed_id IS NULL OR feed_id = r.feed_id) AND NOT r.title_only
    AND NOT keep_visible AND hide_summary @@ r.query
) item
JOIN feed_subscriptions f ON f.id = item.feed_id AND f.owner_id = r.owner_id
  AND (r.folder_id IS NULL OR r.folder_id = f.folder_id)
WHERE r.owner_id = library_user_id()
  AND r.enabled AND (r.expires_at IS NULL OR r.expires_at > now());

-- migrate:down
CREATE OR REPLACE VIEW feed_item_hides WITH (security_invoker = true) AS
SELECT i.id AS item_id, r.name
FROM feed_hide_rules r
JOIN feed_subscriptions f ON f.owner_id = r.owner_id
  AND (r.feed_id IS NULL OR r.feed_id = f.id)
  AND (r.folder_id IS NULL OR r.folder_id = f.folder_id)
JOIN feed_items i ON i.feed_id = f.id AND NOT i.keep_visible
  AND (i.hide_title @@ r.query OR (NOT r.title_only AND i.hide_summary @@ r.query))
WHERE r.owner_id = library_user_id()
  AND r.enabled AND (r.expires_at IS NULL OR r.expires_at > now());
