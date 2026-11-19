import { captureIssue, duplicateKey } from "../library-health.ts";
import { libraryQuery } from "./library-db.ts";

export async function libraryHealth() {
  const { rows } = await libraryQuery<{
    id: string;
    url: string;
    title: string;
    archived: boolean;
    unavailable: boolean;
    busy: boolean;
    has_copy: boolean;
    checked_at: Date | null;
    error_code: string | null;
  }>(`WITH recent AS (
         SELECT DISTINCT ON (bookmark_id) bookmark_id, error_code
         FROM jobs WHERE type = 'article_capture' AND state = 'failed'
         ORDER BY bookmark_id, finished_at DESC NULLS LAST, created_at DESC, id
       )
       SELECT b.id, b.url, coalesce(b.title_override, b.title) AS title,
         b.archived_at IS NOT NULL AS archived, b.capture_state = 'unavailable' AS unavailable,
         b.capture_state IN ('pending', 'fetching') AS busy, b.latest_version IS NOT NULL AS has_copy,
         b.last_checked_at AS checked_at, recent.error_code
       FROM bookmarks AS b LEFT JOIN recent ON recent.bookmark_id = b.id
       WHERE b.trashed_at IS NULL ORDER BY b.saved_at DESC, b.id`);
  type Entry = typeof rows[number];
  const issues: Record<ReturnType<typeof captureIssue>, Entry[]> = {
    gone: [],
    blocked: [],
    timeout: [],
    other: [],
  };
  const groups = new Map<string, Entry[]>();
  for (const item of rows) {
    if (item.unavailable) issues[captureIssue(item.error_code)].push(item);
    const key = duplicateKey(item.url);
    const existing = groups.get(key);
    if (existing) existing.push(item);
    else groups.set(key, [item]);
  }
  const duplicates = Array.from(groups.entries()).filter(([, entries]) =>
    entries.length > 1
  )
    .map(([url, entries]) => ({ url, entries }));
  return { ...issues, duplicates };
}
