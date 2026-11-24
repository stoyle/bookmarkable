-- migrate:up
CREATE FUNCTION feed_hide_boolean_query(text[], smallint[]) RETURNS tsquery
LANGUAGE plpgsql IMMUTABLE STRICT PARALLEL SAFE AS $$
DECLARE
  program smallint := 0;
  stack tsquery[] := '{}';
  depth integer := 0;
BEGIN
  FOREACH program IN ARRAY $2 LOOP
    IF program > 0 AND program <= cardinality($1) THEN
      depth := depth + 1;
      stack[depth] := phraseto_tsquery('simple', feed_hide_words($1[program]));
    ELSIF program IN (-1, -2) AND depth >= 2 THEN
      stack[depth - 1] := CASE WHEN program = -1 THEN stack[depth - 1] && stack[depth]
                              ELSE stack[depth - 1] || stack[depth] END;
      depth := depth - 1;
    ELSE
      RAISE EXCEPTION 'Invalid feed hide expression';
    END IF;
  END LOOP;
  IF depth <> 1 THEN
    RAISE EXCEPTION 'Invalid feed hide expression';
  END IF;
  RETURN stack[1];
END
$$;

-- A separator prevents phrases from spanning the title and summary.
ALTER TABLE feed_items ADD COLUMN hide_text tsvector GENERATED ALWAYS AS (
  to_tsvector('simple', feed_hide_words(title)) || '__feed_hide_separator__:1'::tsvector
  || to_tsvector('simple', feed_hide_words(summary))
) STORED;
CREATE INDEX feed_hide_text_idx ON feed_items USING gin (hide_text);

ALTER TABLE feed_hide_rules
  ADD COLUMN expression text,
  ADD COLUMN logic smallint[],
  ADD COLUMN boolean_query tsquery GENERATED ALWAYS AS (feed_hide_boolean_query(terms, logic)) STORED,
  ADD CHECK ((expression IS NULL) = (logic IS NULL));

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

-- migrate:down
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
ALTER TABLE feed_hide_rules DROP COLUMN boolean_query, DROP COLUMN expression, DROP COLUMN logic;
ALTER TABLE feed_items DROP COLUMN hide_text;
DROP FUNCTION feed_hide_boolean_query(text[], smallint[]);
