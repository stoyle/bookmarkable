-- migrate:up
ALTER TABLE bookmarks ADD UNIQUE (id, owner_id);

ALTER TABLE jobs ADD COLUMN owner_id uuid REFERENCES app_users(id);
UPDATE jobs AS j SET owner_id = b.owner_id FROM bookmarks AS b WHERE b.id = j.bookmark_id;
UPDATE jobs SET owner_id = '00000000-0000-4000-8000-000000000001' WHERE owner_id IS NULL;
ALTER TABLE jobs ALTER COLUMN owner_id SET NOT NULL, ALTER COLUMN owner_id SET DEFAULT library_user_id(),
  DROP CONSTRAINT jobs_bookmark_id_fkey,
  ADD FOREIGN KEY (bookmark_id, owner_id) REFERENCES bookmarks (id, owner_id) ON DELETE CASCADE;
CREATE INDEX jobs_owner_bookmark_idx ON jobs (owner_id, bookmark_id);
DROP POLICY private_library ON jobs;
CREATE POLICY private_library ON jobs TO bookmarkable_library USING (owner_id = library_user_id());

DROP TRIGGER import_capture_control_change ON import_capture_control;
CREATE TRIGGER import_capture_control_change AFTER INSERT OR UPDATE ON import_capture_control
FOR EACH ROW EXECUTE FUNCTION notify_bookmark_change();

ALTER TABLE app_sessions ADD COLUMN authenticated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE app_auth_challenges DROP CONSTRAINT app_auth_challenges_invite_hash_fkey,
  ADD FOREIGN KEY (invite_hash) REFERENCES app_invites (token_hash) ON UPDATE SET NULL,
  DROP CONSTRAINT app_auth_challenges_user_id_fkey,
  ADD COLUMN display_name text;

CREATE TABLE app_auth_limits (
  key text PRIMARY KEY,
  requests integer NOT NULL,
  resets_at timestamptz NOT NULL
);

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Restoring a backup is required to roll back account ownership.';
END $$;
