-- migrate:up
UPDATE bookmarks
SET read_at = coalesce(read_at, archived_at), archived_at = NULL
WHERE archived_at IS NOT NULL;

-- migrate:down
-- Keep the reading state assigned when archived bookmarks moved to Library.
SELECT 1;
