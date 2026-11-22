-- migrate:up
-- Keep the column during rolling deploys. Older instances can still submit
-- Archive while they drain, so translate that action to Mark read.
CREATE FUNCTION retire_bookmark_archive() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW.read_at := coalesce(NEW.read_at, NEW.archived_at);
  NEW.archived_at := NULL;
  RETURN NEW;
END;
$$;

CREATE TRIGGER retire_bookmark_archive
  BEFORE UPDATE OF archived_at ON bookmarks
  FOR EACH ROW WHEN (NEW.archived_at IS NOT NULL)
  EXECUTE FUNCTION retire_bookmark_archive();

-- migrate:down
DROP TRIGGER retire_bookmark_archive ON bookmarks;
DROP FUNCTION retire_bookmark_archive();
