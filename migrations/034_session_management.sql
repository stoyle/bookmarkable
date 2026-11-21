-- migrate:up
ALTER TABLE app_sessions
  ADD COLUMN id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE,
  ADD COLUMN browser_label text;

-- migrate:down
ALTER TABLE app_sessions DROP COLUMN browser_label, DROP COLUMN id;
