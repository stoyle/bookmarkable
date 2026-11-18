-- migrate:up
CREATE TABLE bookmark_versions (
  bookmark_id uuid NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  captured_at timestamptz,
  title text NOT NULL,
  byline text,
  article_html text,
  article_text text,
  original_html text,
  PRIMARY KEY (bookmark_id, version)
);

ALTER TABLE bookmarks
  ADD COLUMN latest_version integer,
  ADD COLUMN last_checked_at timestamptz,
  ADD COLUMN last_check_changed boolean;

INSERT INTO bookmark_versions (
  bookmark_id, version, title, byline, article_html, article_text, original_html
)
SELECT id, 1, title, byline, article_html, article_text, original_html
FROM bookmarks
WHERE article_html IS NOT NULL OR original_html IS NOT NULL;

UPDATE bookmarks SET latest_version = 1
WHERE article_html IS NOT NULL OR original_html IS NOT NULL;

CREATE FUNCTION notify_bookmark_change() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('bookmark_changes', '');
  RETURN NULL;
END;
$$;

CREATE TRIGGER bookmark_change
AFTER INSERT OR UPDATE OR DELETE ON bookmarks
FOR EACH ROW
EXECUTE FUNCTION notify_bookmark_change();

-- migrate:down
DROP TRIGGER bookmark_change ON bookmarks;
DROP FUNCTION notify_bookmark_change();
ALTER TABLE bookmarks DROP COLUMN latest_version, DROP COLUMN last_checked_at, DROP COLUMN last_check_changed;
DROP TABLE bookmark_versions;
