import { automaticCopiesForWrite } from "./capture-queue.ts";
import { youtubeVideoId } from "../youtube.ts";
import { bookmarkDigest } from "./bookmarks.ts";
import { libraryQuery } from "./library-db.ts";
import type { ImportedBookmark } from "./import-file.ts";

export async function findImportDuplicates(bookmarks: ImportedBookmark[]) {
  if (!bookmarks.length) return new Set<string>();
  const result = await libraryQuery<{ url: string }>(
    "SELECT url FROM bookmarks WHERE url_digest = ANY($1::bytea[])",
    [bookmarks.map(({ url }) => bookmarkDigest(url))],
  );
  return new Set(result.rows.map(({ url }) => url));
}

export async function importBookmarks(bookmarks: ImportedBookmark[]) {
  if (!bookmarks.length) return 0;
  const rows = bookmarks.map((item) => ({
    url: item.url,
    digest: bookmarkDigest(item.url).toString("hex"),
    domain: new URL(item.url).hostname,
    title: item.title,
    tags: item.tags,
    notes: item.notes,
    saved_at: item.savedAt,
    unread: item.unread,
    article: !youtubeVideoId(item.url),
  }));
  const result = await libraryQuery(
    `INSERT INTO bookmarks (url, url_digest, domain, title, title_override, tags, notes, saved_at, read_at, added_via, imported_at, capture_state, import_capture)
     SELECT url, decode(digest, 'hex'), domain, title, nullif(title, url), tags, notes,
       coalesce(saved_at, now()), CASE WHEN unread THEN NULL ELSE now() END, 'import', now(),
       CASE WHEN article AND enabled THEN 'pending' ELSE 'live' END, article AND enabled
     FROM (SELECT ${automaticCopiesForWrite} AS enabled) AS preference
     CROSS JOIN jsonb_to_recordset($1::jsonb) AS b(
       url text, digest text, domain text, title text, tags text[], notes text,
       saved_at timestamptz, unread boolean, article boolean
     )
     ORDER BY digest
     ON CONFLICT (owner_id, url_digest) DO NOTHING`,
    [JSON.stringify(rows)],
  );
  return result.rowCount ?? 0;
}
