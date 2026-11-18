-- migrate:up
CREATE TABLE jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type <> ''),
  state text NOT NULL DEFAULT 'queued' CHECK (state IN ('queued', 'running', 'succeeded', 'failed')),
  bookmark_id uuid REFERENCES bookmarks(id) ON DELETE CASCADE,
  source text,
  batch_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  started_at timestamptz,
  finished_at timestamptz,
  claim_id uuid,
  error_code text,
  CHECK (type <> 'article_capture' OR
    (bookmark_id IS NOT NULL AND source IS NOT NULL AND source IN ('save', 'refresh', 'import'))),
  CHECK ((state = 'running') = (claim_id IS NOT NULL))
);

CREATE UNIQUE INDEX jobs_active_bookmark_type_idx ON jobs (bookmark_id, type)
  WHERE state IN ('queued', 'running');
CREATE INDEX jobs_claim_idx ON jobs (type, state, created_at, id)
  WHERE state IN ('queued', 'running');
CREATE INDEX jobs_capture_started_idx ON jobs (started_at)
  WHERE type = 'article_capture' AND started_at IS NOT NULL;

INSERT INTO jobs (type, state, bookmark_id, source, created_at, started_at, finished_at, claim_id, error_code)
SELECT 'article_capture', CASE capture_state
    WHEN 'pending' THEN 'queued' WHEN 'fetching' THEN 'running'
    WHEN 'ready' THEN 'succeeded' ELSE 'failed' END,
  id, CASE WHEN import_capture THEN 'import' ELSE 'save' END, saved_at,
  coalesce(import_attempted_at, claimed_at, last_checked_at),
  CASE WHEN capture_state IN ('ready', 'unavailable') THEN last_checked_at END,
  CASE WHEN capture_state = 'fetching' THEN claim_id END,
  CASE WHEN capture_state = 'unavailable' THEN 'unavailable' END
FROM bookmarks
WHERE import_capture OR capture_state IN ('pending', 'fetching');

-- migrate:down
DROP TABLE jobs;
