-- migrate:up
-- Reconcile captures that an older worker finished during the migration.
UPDATE jobs AS j SET
  state = CASE b.capture_state WHEN 'ready' THEN 'succeeded' WHEN 'pending' THEN 'queued' ELSE 'failed' END,
  finished_at = CASE WHEN b.capture_state <> 'pending' THEN coalesce(b.last_checked_at, now()) END,
  error_code = CASE WHEN b.capture_state = 'unavailable' THEN 'unavailable' END,
  claim_id = NULL
FROM bookmarks AS b
WHERE j.type = 'article_capture' AND j.state = 'running' AND j.bookmark_id = b.id
  AND b.capture_state IN ('ready', 'pending', 'unavailable');

CREATE FUNCTION require_capture_job_claim() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT FROM jobs WHERE bookmark_id = NEW.id AND type = 'article_capture'
      AND state = 'running' AND claim_id = NEW.claim_id
  ) THEN
    RAISE EXCEPTION 'Article capture requires a running job claim'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER bookmark_capture_job_claim
BEFORE UPDATE OF capture_state, claim_id ON bookmarks
FOR EACH ROW WHEN (NEW.capture_state = 'fetching' AND NEW.claim_id IS DISTINCT FROM OLD.claim_id)
EXECUTE FUNCTION require_capture_job_claim();

-- migrate:down
DROP TRIGGER bookmark_capture_job_claim ON bookmarks;
DROP FUNCTION require_capture_job_claim();
