-- migrate:up
CREATE TABLE saved_searches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
  path text NOT NULL CHECK (path LIKE '/?%' AND char_length(path) <= 8000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX saved_searches_name_idx ON saved_searches (lower(name));

-- migrate:down
DROP TABLE saved_searches;
