-- migrate:up
-- Kept independently of feed retention and publisher article versions.
ALTER TABLE bookmarks ADD COLUMN feed_snapshot jsonb;

-- Attach only after a successful insert. A duplicate save must never reserve
-- storage or bring back an item the member has cleared.
CREATE FUNCTION account_feed_snapshot() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    RAISE EXCEPTION 'Feed items must be attached after saving the bookmark';
  END IF;
  IF TG_OP = 'DELETE' OR NEW.feed_snapshot IS NULL THEN
    UPDATE public.capture_storage
       SET bytes = bytes - octet_length(OLD.feed_snapshot::text)
     WHERE owner_id = OLD.owner_id;
    RETURN NEW;
  END IF;
  IF OLD.feed_snapshot IS NOT NULL THEN
    RAISE EXCEPTION 'A saved feed item cannot be replaced';
  END IF;

  -- Serialize the eligibility check with publisher cleanup and blocking.
  LOCK TABLE public.copy_blocks IN SHARE MODE;
  IF public.copy_blocked(NEW.url)
     OR public.copy_blocked(NEW.feed_snapshot->>'feed_url')
     OR public.copy_blocked(NEW.feed_snapshot->>'effective_url') THEN
    RETURN NULL;
  END IF;
  UPDATE public.capture_storage SET bytes = bytes + octet_length(NEW.feed_snapshot::text)
    WHERE owner_id = NEW.owner_id AND (
      bytes + octet_length(NEW.feed_snapshot::text) <= 268435456 OR
      EXISTS (SELECT FROM public.app_users WHERE id = NEW.owner_id AND role = 'admin')
    );
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION account_feed_snapshot() FROM PUBLIC;
CREATE TRIGGER reject_inline_feed_snapshot BEFORE INSERT ON bookmarks
  FOR EACH ROW WHEN (NEW.feed_snapshot IS NOT NULL)
  EXECUTE FUNCTION account_feed_snapshot();
CREATE TRIGGER save_feed_snapshot BEFORE UPDATE OF feed_snapshot ON bookmarks
  FOR EACH ROW WHEN (OLD.feed_snapshot IS DISTINCT FROM NEW.feed_snapshot)
  EXECUTE FUNCTION account_feed_snapshot();
CREATE TRIGGER remove_feed_snapshot AFTER DELETE ON bookmarks
  FOR EACH ROW WHEN (OLD.feed_snapshot IS NOT NULL)
  EXECUTE FUNCTION account_feed_snapshot();

-- migrate:down
UPDATE bookmarks SET feed_snapshot = NULL WHERE feed_snapshot IS NOT NULL;
DROP TRIGGER remove_feed_snapshot ON bookmarks;
DROP TRIGGER reject_inline_feed_snapshot ON bookmarks;
DROP TRIGGER save_feed_snapshot ON bookmarks;
DROP FUNCTION account_feed_snapshot();
ALTER TABLE bookmarks DROP COLUMN feed_snapshot;
