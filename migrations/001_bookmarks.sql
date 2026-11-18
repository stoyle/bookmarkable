-- migrate:up
CREATE TABLE bookmarks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL,
  url_digest bytea NOT NULL UNIQUE,
  domain text NOT NULL,
  title text NOT NULL,
  byline text,
  excerpt text,
  article_html text,
  article_text text,
  notes text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  saved_at timestamptz NOT NULL DEFAULT now(),
  read_at timestamptz,
  capture_state text NOT NULL DEFAULT 'pending'
    CHECK (capture_state IN ('pending', 'fetching', 'ready', 'unavailable')),
  claim_id uuid,
  claimed_at timestamptz,
  search_vector tsvector GENERATED ALWAYS AS (
    setweight(to_tsvector('simple', title), 'A') ||
    setweight(to_tsvector('simple', url), 'B') ||
    setweight(to_tsvector('simple', notes), 'B') ||
    setweight(to_tsvector('simple', coalesce(article_text, '')), 'C')
  ) STORED
);

CREATE INDEX bookmarks_search_idx ON bookmarks USING gin (search_vector);
CREATE INDEX bookmarks_tags_idx ON bookmarks USING gin (tags);
CREATE INDEX bookmarks_saved_idx ON bookmarks (saved_at DESC, id);
CREATE INDEX bookmarks_queue_idx ON bookmarks (saved_at DESC, id) WHERE read_at IS NULL;
CREATE INDEX bookmarks_capture_idx ON bookmarks (saved_at)
  WHERE capture_state IN ('pending', 'fetching');

-- migrate:down
DROP TABLE bookmarks;
