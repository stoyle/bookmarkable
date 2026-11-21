import { captureIssue, duplicateKey } from "../library-health.ts";
import { libraryQuery } from "./library-db.ts";

const latestFailure = `SELECT j.error_code, j.blocked_host FROM jobs AS j
  WHERE b.capture_state = 'unavailable' AND j.owner_id = b.owner_id AND j.bookmark_id = b.id
    AND j.type = 'article_capture' AND j.state = 'failed'
  ORDER BY j.finished_at DESC NULLS LAST, j.created_at DESC, j.id
  LIMIT 1`;

export async function latestCaptureFailureCode(bookmarkId: string) {
  const { rows } = await libraryQuery<{ error_code: string | null }>(
    `SELECT recent.error_code FROM bookmarks AS b
     LEFT JOIN LATERAL (${latestFailure}) AS recent ON true WHERE b.id = $1`,
    [bookmarkId],
  );
  return rows[0]?.error_code;
}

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
    blocked_host: string | null;
  }>(`SELECT b.id, b.url, coalesce(b.title_override, b.title) AS title,
         b.archived_at IS NOT NULL AS archived, b.capture_state = 'unavailable' AS unavailable,
         b.capture_state IN ('pending', 'fetching') AS busy, b.latest_version IS NOT NULL AS has_copy,
         b.last_checked_at AS checked_at, recent.error_code, recent.blocked_host
       FROM bookmarks AS b LEFT JOIN LATERAL (${latestFailure}) AS recent ON true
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
