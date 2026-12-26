-- migrate:up
-- A quote can occur at multiple offsets and in multiple versions. Keep every
-- passage and its note even after removing their original anchors.
ALTER TABLE bookmark_highlights ADD COLUMN detached boolean NOT NULL DEFAULT false
  CHECK (NOT detached OR (version IS NULL AND live_revision IS NULL));
DROP INDEX bookmark_highlights_selection;
CREATE UNIQUE INDEX bookmark_highlights_selection ON bookmark_highlights
  (bookmark_id, version, live_revision, start_offset, end_offset, md5(quote))
  NULLS NOT DISTINCT WHERE NOT detached;

CREATE TABLE copy_blocks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  target text NOT NULL CHECK (target <> '')
);
-- Full URLs may be larger than a btree key.
CREATE UNIQUE INDEX copy_blocks_target ON copy_blocks (md5(target));

-- Inputs are serialized HTTP(S) URLs. Ignore fragments and DNS root dots.
CREATE FUNCTION copy_matches(address text, target text) RETURNS boolean
LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE AS $$
  SELECT CASE WHEN strpos(target, '://') > 0 THEN
    regexp_replace(split_part(address, '#', 1), '^(https?://[^/:]+?)\.+([:/])', '\1\2') = target
  ELSE
    right('.' || rtrim(split_part(split_part(address, '/', 3), ':', 1), '.'), length(target) + 1) = '.' || target
  END
$$;

-- The restricted library role can check eligibility without reading the list.
CREATE FUNCTION copy_blocked(address text) RETURNS boolean
LANGUAGE sql STABLE STRICT SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
  SELECT EXISTS (SELECT FROM public.copy_blocks WHERE public.copy_matches(address, target))
$$;
REVOKE ALL ON FUNCTION copy_blocked(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION copy_blocked(text) TO bookmarkable_library;

-- Cover saves and imports, including clients still running during deployment.
CREATE FUNCTION skip_blocked_copy() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF public.copy_blocked(NEW.url) THEN
    IF TG_OP = 'UPDATE' AND OLD.capture_state IN ('live', 'ready', 'unavailable') THEN
      RETURN NULL;
    END IF;
    NEW.capture_state := 'live';
    NEW.import_capture := false;
  END IF;
  RETURN NEW;
END;
$$;
CREATE TRIGGER skip_blocked_copy BEFORE INSERT OR UPDATE OF capture_state ON bookmarks
  FOR EACH ROW WHEN (NEW.capture_state = 'pending') EXECUTE FUNCTION skip_blocked_copy();

-- migrate:down
DROP TRIGGER skip_blocked_copy ON bookmarks;
DROP FUNCTION skip_blocked_copy(), copy_blocked(text), copy_matches(text, text);
DROP TABLE copy_blocks;
DROP INDEX bookmark_highlights_selection;
-- Fails safely if the old schema cannot represent duplicate detached quotes.
CREATE UNIQUE INDEX bookmark_highlights_selection ON bookmark_highlights
  (bookmark_id, version, live_revision, start_offset, end_offset, md5(quote)) NULLS NOT DISTINCT;
ALTER TABLE bookmark_highlights DROP COLUMN detached;
