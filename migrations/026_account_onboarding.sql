-- migrate:up
ALTER TABLE app_users ADD COLUMN onboarding_pending boolean NOT NULL DEFAULT false;
ALTER TABLE app_users ALTER COLUMN onboarding_pending SET DEFAULT true;

-- migrate:down
ALTER TABLE app_users DROP COLUMN onboarding_pending;
