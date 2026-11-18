-- migrate:up
CREATE TABLE app_invites (
  token_hash text PRIMARY KEY,
  label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
  setup_user_id uuid REFERENCES app_users(id),
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  revoked_at timestamptz
);

CREATE UNIQUE INDEX app_invites_single_setup ON app_invites (setup_user_id);

CREATE TABLE app_passkeys (
  id text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  public_key bytea NOT NULL,
  sign_count bigint NOT NULL CHECK (sign_count >= 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX app_passkeys_user_idx ON app_passkeys (user_id);

CREATE TABLE app_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX app_sessions_user_idx ON app_sessions (user_id);

CREATE TABLE app_auth_challenges (
  token_hash text PRIMARY KEY,
  challenge text NOT NULL,
  kind text NOT NULL CHECK (kind IN ('invite', 'add', 'login')),
  invite_hash text REFERENCES app_invites(token_hash),
  user_id uuid REFERENCES app_users(id),
  expires_at timestamptz NOT NULL
);

-- migrate:down
DO $$ BEGIN
  RAISE EXCEPTION 'Restoring a backup is required to roll back passkey accounts.';
END $$;
