-- migrate:up
ALTER TABLE bookmarks DROP CONSTRAINT bookmarks_owner_id_fkey,
  ADD FOREIGN KEY (owner_id) REFERENCES app_users(id) ON DELETE CASCADE;
ALTER TABLE jobs DROP CONSTRAINT jobs_owner_id_fkey,
  ADD FOREIGN KEY (owner_id) REFERENCES app_users(id) ON DELETE CASCADE;
ALTER TABLE saved_searches DROP CONSTRAINT saved_searches_owner_id_fkey,
  ADD FOREIGN KEY (owner_id) REFERENCES app_users(id) ON DELETE CASCADE;
ALTER TABLE import_capture_control DROP CONSTRAINT import_capture_control_owner_id_fkey,
  ADD FOREIGN KEY (owner_id) REFERENCES app_users(id) ON DELETE CASCADE;

CREATE TABLE account_deletions (
  user_id uuid PRIMARY KEY,
  deleted_at timestamptz NOT NULL DEFAULT now()
);

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Account deletion cannot be reversed. Preserve the deletion ledger when restoring a backup.';
END $$;
