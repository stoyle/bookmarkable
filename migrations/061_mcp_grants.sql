-- migrate:up
-- Grants inherit session revocation, including sign-out and suspension.
CREATE TABLE mcp_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id uuid NOT NULL REFERENCES app_sessions(id) ON DELETE CASCADE,
  client_id text NOT NULL,
  redirect_uri text NOT NULL,
  resource text NOT NULL,
  scope text NOT NULL,
  challenge text NOT NULL,
  code_hash text UNIQUE,
  access_hash text UNIQUE,
  expires_at timestamptz NOT NULL,
  CHECK ((code_hash IS NULL) <> (access_hash IS NULL))
);
CREATE INDEX mcp_grants_session_idx ON mcp_grants(session_id);

-- migrate:down
DROP TABLE mcp_grants;
