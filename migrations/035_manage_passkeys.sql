-- migrate:up
ALTER TABLE app_passkeys
  ADD COLUMN management_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN browser_label text,
  ADD COLUMN last_used_at timestamptz;

-- migrate:down
ALTER TABLE app_passkeys
  DROP COLUMN last_used_at, DROP COLUMN browser_label, DROP COLUMN management_id;
