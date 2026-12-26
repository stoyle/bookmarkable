-- migrate:up
ALTER TABLE import_capture_control ADD COLUMN automatic_copies boolean NOT NULL DEFAULT false;

-- New links need either a full capture or metadata, never both. Removing
-- a private copy still uses the separate metadata trigger from migration 044.
DROP TRIGGER queue_new_bookmark_metadata ON bookmarks;
CREATE TRIGGER queue_new_bookmark_metadata AFTER INSERT ON bookmarks
  FOR EACH ROW WHEN (NEW.latest_version IS NULL AND NEW.capture_state <> 'pending')
  EXECUTE FUNCTION queue_bookmark_metadata();

CREATE FUNCTION queue_new_bookmark_copy() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.jobs (type, bookmark_id, owner_id, source)
  VALUES ('article_capture', NEW.id, NEW.owner_id,
    CASE WHEN NEW.import_capture THEN 'import' ELSE 'save' END);
  RETURN NULL;
END;
$$;
CREATE TRIGGER queue_new_bookmark_copy AFTER INSERT ON bookmarks
  FOR EACH ROW WHEN (NEW.latest_version IS NULL AND NEW.capture_state = 'pending')
  EXECUTE FUNCTION queue_new_bookmark_copy();

-- migrate:down
DROP TRIGGER queue_new_bookmark_copy ON bookmarks;
DROP FUNCTION queue_new_bookmark_copy();
DROP TRIGGER queue_new_bookmark_metadata ON bookmarks;
CREATE TRIGGER queue_new_bookmark_metadata AFTER INSERT ON bookmarks
  FOR EACH ROW WHEN (NEW.latest_version IS NULL)
  EXECUTE FUNCTION queue_bookmark_metadata();
ALTER TABLE import_capture_control DROP COLUMN automatic_copies;
