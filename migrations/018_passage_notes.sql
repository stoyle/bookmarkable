-- migrate:up
ALTER TABLE bookmark_highlights ADD COLUMN note text NOT NULL DEFAULT ''
  CHECK (char_length(note) <= 2000);

-- migrate:down
ALTER TABLE bookmark_highlights DROP COLUMN note;
