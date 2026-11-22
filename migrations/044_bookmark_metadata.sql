-- migrate:up
ALTER TABLE bookmarks ADD COLUMN link_metadata jsonb;

CREATE FUNCTION queue_bookmark_metadata() RETURNS trigger
LANGUAGE plpgsql SET search_path = pg_catalog, pg_temp AS $$
BEGIN
  INSERT INTO public.jobs (type, bookmark_id, owner_id)
  VALUES ('bookmark_metadata', NEW.id, NEW.owner_id)
  ON CONFLICT (bookmark_id, type) WHERE state IN ('queued', 'running') DO NOTHING;
  RETURN NULL;
END;
$$;

CREATE TRIGGER queue_new_bookmark_metadata AFTER INSERT ON bookmarks
  FOR EACH ROW WHEN (NEW.latest_version IS NULL)
  EXECUTE FUNCTION queue_bookmark_metadata();

CREATE TRIGGER queue_removed_copy_metadata AFTER UPDATE OF latest_version ON bookmarks
  FOR EACH ROW WHEN (OLD.latest_version IS NOT NULL AND NEW.latest_version IS NULL
    AND NEW.link_metadata IS NULL)
  EXECUTE FUNCTION queue_bookmark_metadata();

INSERT INTO jobs (type, bookmark_id, owner_id, created_at)
SELECT 'bookmark_metadata', id, owner_id, saved_at FROM bookmarks
WHERE latest_version IS NULL;

-- migrate:down
DROP TRIGGER queue_removed_copy_metadata ON bookmarks;
DROP TRIGGER queue_new_bookmark_metadata ON bookmarks;
DROP FUNCTION queue_bookmark_metadata();
DELETE FROM jobs WHERE type = 'bookmark_metadata';
ALTER TABLE bookmarks DROP COLUMN link_metadata;
