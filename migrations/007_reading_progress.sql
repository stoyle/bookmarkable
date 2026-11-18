-- migrate:up
CREATE TABLE reading_progress (
  singleton boolean PRIMARY KEY DEFAULT true CHECK (singleton),
  bookmark_id uuid NOT NULL REFERENCES bookmarks(id) ON DELETE CASCADE,
  version integer NOT NULL CHECK (version > 0),
  offset_px integer NOT NULL CHECK (offset_px BETWEEN 120 AND 10000000)
);

-- migrate:down
DROP TABLE reading_progress;
