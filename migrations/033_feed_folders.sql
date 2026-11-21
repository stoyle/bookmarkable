-- migrate:up
CREATE TABLE feed_folders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL DEFAULT library_user_id() REFERENCES app_users(id) ON DELETE CASCADE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 160 AND btrim(name) = name),
  UNIQUE (owner_id, id)
);
CREATE UNIQUE INDEX feed_folders_owner_name_idx ON feed_folders (owner_id, lower(name));
ALTER TABLE feed_folders ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_feed_folders ON feed_folders TO bookmarkable_library USING (owner_id = library_user_id());
GRANT SELECT, INSERT, UPDATE, DELETE ON feed_folders TO bookmarkable_library;

ALTER TABLE feed_subscriptions ADD COLUMN folder_id uuid;
ALTER TABLE feed_subscriptions ADD CONSTRAINT feed_subscription_folder
  FOREIGN KEY (owner_id, folder_id) REFERENCES feed_folders(owner_id, id) ON DELETE SET NULL (folder_id);
CREATE INDEX feed_subscription_folder_idx ON feed_subscriptions (owner_id, folder_id);

-- migrate:down
ALTER TABLE feed_subscriptions DROP COLUMN folder_id;
DROP TABLE feed_folders;
