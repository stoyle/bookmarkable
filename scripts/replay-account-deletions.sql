\set ON_ERROR_STOP on
BEGIN;

CREATE TEMP TABLE deletion_input (
  user_id uuid PRIMARY KEY,
  deleted_at timestamptz NOT NULL
) ON COMMIT DROP;

\copy deletion_input FROM PSTDIN WITH (FORMAT csv, HEADER true)

DELETE FROM app_auth_challenges AS c
USING deletion_input AS d, app_users AS u
WHERE c.user_id = d.user_id AND u.id = d.user_id AND u.role = 'member';

DELETE FROM app_users AS u USING deletion_input AS d
WHERE u.id = d.user_id AND u.role = 'member';

INSERT INTO account_deletions (user_id, deleted_at)
SELECT user_id, deleted_at FROM deletion_input
ON CONFLICT (user_id) DO NOTHING;

COMMIT;
