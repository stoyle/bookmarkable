-- migrate:up
ALTER TABLE app_users ADD COLUMN deletion_scheduled_at timestamptz,
  ADD CONSTRAINT scheduled_deletion_requires_suspension
    CHECK (deletion_scheduled_at IS NULL OR (role = 'member' AND disabled_at IS NOT NULL));

CREATE INDEX app_users_deletion_schedule_idx ON app_users (deletion_scheduled_at)
  WHERE deletion_scheduled_at IS NOT NULL;

-- migrate:down
DROP INDEX app_users_deletion_schedule_idx;
ALTER TABLE app_users DROP CONSTRAINT scheduled_deletion_requires_suspension,
  DROP COLUMN deletion_scheduled_at;
