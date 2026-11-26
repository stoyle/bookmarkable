-- migrate:up
INSERT INTO jobs (type, bookmark_id, owner_id, source, created_at)
SELECT 'bookmark_metadata', id, owner_id, 'youtube_metadata_backfill', saved_at
FROM bookmarks
WHERE latest_version IS NULL AND trashed_at IS NULL AND title_override IS NULL
  AND (title = url OR lower(btrim(title)) IN
    ('youtube', 'youtube video', 'youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtu.be'))
  AND (url ~* '^https?://youtu\.be/[A-Za-z0-9_-]{11}/?([?#]|$)'
    OR url ~* '^https?://((www|m|music)\.)?youtube\.com/(shorts|live|embed)/[A-Za-z0-9_-]{11}/?([?#]|$)'
    OR url ~* '^https?://((www|m|music)\.)?youtube\.com/watch\?([^#]*&)?v=[A-Za-z0-9_-]{11}([&#]|$)')
ON CONFLICT (bookmark_id, type) WHERE state IN ('queued', 'running') DO NOTHING;

-- migrate:down
DELETE FROM jobs
WHERE type = 'bookmark_metadata' AND source = 'youtube_metadata_backfill' AND state = 'queued';
