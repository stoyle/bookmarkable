-- migrate:up
-- If an older worker stopped mid-capture, keep the link and leave retry to the user.
UPDATE bookmarks
SET capture_state = 'unavailable', last_checked_at = claimed_at,
    last_check_changed = NULL, claimed_at = NULL, claim_id = NULL
WHERE import_capture AND capture_state = 'fetching' AND import_attempted_at IS NULL;

ALTER TABLE bookmarks ADD CONSTRAINT bookmarks_import_capture_claim
  CHECK (NOT import_capture OR capture_state <> 'fetching'
    OR (import_attempted_at IS NOT NULL AND claimed_at IS NOT DISTINCT FROM import_attempted_at));

-- migrate:down
ALTER TABLE bookmarks DROP CONSTRAINT bookmarks_import_capture_claim;
