-- migrate:up
CREATE TABLE collections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT library_user_id() REFERENCES app_users(id) ON DELETE CASCADE,
  parent_id uuid,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160 AND btrim(name) = name),
  icon text NOT NULL DEFAULT '' CHECK (char_length(icon) <= 12),
  UNIQUE (owner_id, id),
  CHECK (parent_id IS DISTINCT FROM id),
  FOREIGN KEY (owner_id, parent_id) REFERENCES collections(owner_id, id)
);
CREATE UNIQUE INDEX collection_names ON collections (owner_id, parent_id, lower(name)) NULLS NOT DISTINCT;
ALTER TABLE collections ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_collections ON collections TO bookmarkable_library USING (owner_id = library_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON collections TO bookmarkable_library;

ALTER TABLE bookmarks ADD COLUMN collection_id uuid,
  ADD COLUMN pinned boolean NOT NULL DEFAULT false,
  ADD FOREIGN KEY (owner_id, collection_id) REFERENCES collections(owner_id, id)
    ON DELETE SET NULL (collection_id);
CREATE INDEX bookmark_collection ON bookmarks (owner_id, collection_id, saved_at DESC, id);

-- migrate:down
ALTER TABLE bookmarks DROP COLUMN collection_id, DROP COLUMN pinned;
DROP TABLE collections;
