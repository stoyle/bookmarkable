-- migrate:up
ALTER TABLE bookmarks ADD COLUMN title_override text;
ALTER TABLE bookmarks DROP COLUMN search_vector;
ALTER TABLE bookmarks ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', coalesce(title_override, title)), 'A') ||
  setweight(to_tsvector('simple', url), 'B') ||
  setweight(to_tsvector('simple', notes), 'B') ||
  setweight(to_tsvector('simple', coalesce(article_text, '')), 'C')
) STORED;
CREATE INDEX bookmarks_search_idx ON bookmarks USING gin (search_vector);

-- migrate:down
ALTER TABLE bookmarks DROP COLUMN search_vector;
ALTER TABLE bookmarks DROP COLUMN title_override;
ALTER TABLE bookmarks ADD COLUMN search_vector tsvector GENERATED ALWAYS AS (
  setweight(to_tsvector('simple', title), 'A') ||
  setweight(to_tsvector('simple', url), 'B') ||
  setweight(to_tsvector('simple', notes), 'B') ||
  setweight(to_tsvector('simple', coalesce(article_text, '')), 'C')
) STORED;
CREATE INDEX bookmarks_search_idx ON bookmarks USING gin (search_vector);
