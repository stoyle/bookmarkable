-- migrate:up
CREATE TABLE bookmark_highlights (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bookmark_id uuid NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
  version integer,
  start_offset integer,
  end_offset integer,
  quote text NOT NULL CHECK (char_length(quote) BETWEEN 1 AND 2000),
  created_at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (bookmark_id, version) REFERENCES bookmark_versions(bookmark_id, version) ON DELETE CASCADE,
  CHECK (
    (version IS NULL AND start_offset IS NULL AND end_offset IS NULL) OR
    (version IS NOT NULL AND start_offset IS NOT NULL AND end_offset IS NOT NULL
      AND start_offset >= 0 AND end_offset > start_offset)
  )
);

CREATE UNIQUE INDEX bookmark_highlights_selection
  ON bookmark_highlights (bookmark_id, version, start_offset, end_offset, md5(quote))
  NULLS NOT DISTINCT;

CREATE TRIGGER highlight_change
AFTER INSERT OR DELETE ON bookmark_highlights
FOR EACH STATEMENT EXECUTE FUNCTION notify_bookmark_change();

-- migrate:down
DROP TABLE bookmark_highlights;
