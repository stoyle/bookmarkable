-- migrate:up
CREATE TABLE feed_reading_sessions (
  owner_id uuid NOT NULL DEFAULT library_user_id() REFERENCES app_users(id) ON DELETE CASCADE,
  scope bytea NOT NULL,
  items uuid[] NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY (owner_id, scope)
);
ALTER TABLE feed_reading_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY private_feed_reading_sessions ON feed_reading_sessions TO bookmarkable_library
  USING (owner_id = library_user_id());
GRANT SELECT, INSERT, DELETE ON feed_reading_sessions TO bookmarkable_library;

ALTER TABLE reading_progress ADD COLUMN observed_at bigint;

-- migrate:down
ALTER TABLE reading_progress DROP COLUMN observed_at;
DROP TABLE feed_reading_sessions;
