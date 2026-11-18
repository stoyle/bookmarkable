-- migrate:up
LOCK TABLE bookmarks IN SHARE ROW EXCLUSIVE MODE;

-- Preserve any legacy copy that has no matching saved version.
WITH preserved AS (
  INSERT INTO bookmark_versions (
    bookmark_id, version, captured_at, title, byline, article_html, article_text, original_html
  )
  SELECT b.id,
    greatest(coalesce(b.latest_version, 0), coalesce((
      SELECT max(version) FROM bookmark_versions WHERE bookmark_id = b.id
    ), 0)) + 1,
    b.last_checked_at, b.title, b.byline, coalesce(b.article_html, v.article_html),
    b.article_text, coalesce(b.original_html, v.original_html)
  FROM bookmarks AS b
  LEFT JOIN bookmark_versions AS v ON v.bookmark_id = b.id AND v.version = b.latest_version
  WHERE (b.article_html IS NOT NULL AND b.article_html IS DISTINCT FROM v.article_html)
     OR (b.original_html IS NOT NULL AND b.original_html IS DISTINCT FROM v.original_html)
  RETURNING bookmark_id, version
)
UPDATE bookmarks AS b SET latest_version = p.version
FROM preserved AS p WHERE p.bookmark_id = b.id;

ALTER TABLE bookmarks DROP COLUMN article_html, DROP COLUMN original_html;

-- migrate:down
ALTER TABLE bookmarks ADD COLUMN article_html text, ADD COLUMN original_html text;
UPDATE bookmarks AS b SET article_html = v.article_html, original_html = v.original_html
FROM bookmark_versions AS v WHERE v.bookmark_id = b.id AND v.version = b.latest_version;
