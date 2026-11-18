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
  }));
  const result = await libraryQuery(
    `WITH imported AS (
      INSERT INTO bookmarks (url, url_digest, domain, title, title_override, tags, notes, saved_at, read_at, import_capture)
     SELECT url, decode(digest, 'hex'), domain, title, nullif(title, url), tags, notes,
       coalesce(saved_at, now()), CASE WHEN unread THEN NULL ELSE now() END, true
     FROM jsonb_to_recordset($1::jsonb) AS b(
       url text, digest text, domain text, title text, tags text[], notes text,
       saved_at timestamptz, unread boolean
     )
     ORDER BY digest
     ON CONFLICT (owner_id, url_digest) DO NOTHING RETURNING id, saved_at
    )
    INSERT INTO jobs (type, bookmark_id, source, batch_id, created_at)
    SELECT 'article_capture', id, 'import', (SELECT gen_random_uuid()), saved_at FROM imported`,
    [JSON.stringify(rows)],
  );
  return result.rowCount ?? 0;
}
