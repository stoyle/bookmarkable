import { automaticCopiesForWrite } from "./capture-queue.ts";
import { youtubeVideoId } from "../youtube.ts";
import { bookmarkDigest } from "./bookmarks.ts";
import { randomUUID } from "node:crypto";
import { lockCollections } from "./collections.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";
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
  return withLibraryWrite(async (client) => {
    const destinations = new Map<string, string>();
    if (bookmarks.some((item) => item.folders?.length)) {
      await lockCollections(client);
      const existing = await client.query<{
        id: string;
        parent_id: string | null;
        name: string;
      }>("SELECT id,parent_id,name FROM collections");
      const key = (parent: string | null, name: string) =>
        (parent ?? "") + "/" + name.toLowerCase();
      const folders = new Map(
        existing.rows.map((folder) => [
          key(folder.parent_id, folder.name),
          folder.id,
        ]),
      );
      const fresh = [];
      const duplicates = await client.query<{ url: string }>(
        "SELECT url FROM bookmarks WHERE url_digest=ANY($1::bytea[])",
        [bookmarks.map((item) => bookmarkDigest(item.url))],
      );
      const known = new Set(duplicates.rows.map((item) => item.url));
      for (const item of bookmarks) {
        if (!item.folders || known.has(item.url)) continue;
        let parent: string | null = null;
        for (const name of item.folders) {
          const path = key(parent, name);
          let id = folders.get(path);
          if (!id) {
            id = randomUUID();
            folders.set(path, id);
            fresh.push({ id, parent, name });
          }
          parent = id;
        }
        if (parent) destinations.set(item.url, parent);
      }
      if (fresh.length)
        await client.query(
          `INSERT INTO collections (id,parent_id,name) SELECT id,parent,name FROM jsonb_to_recordset($1::jsonb) f(id uuid,parent uuid,name text)`,
          [JSON.stringify(fresh)],
        );
    }
    const rows = bookmarks.map((item) => ({
      collection_id: destinations.get(item.url),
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
    const result = await client.query(
      `INSERT INTO bookmarks (collection_id, url, url_digest, domain, title, title_override, tags, notes, saved_at, read_at, added_via, imported_at, capture_state, import_capture)
     SELECT collection_id, url, decode(digest, 'hex'), domain, title, nullif(title, url), tags, notes,
       coalesce(saved_at, now()), CASE WHEN unread THEN NULL ELSE now() END, 'import', now(),
       CASE WHEN article AND enabled THEN 'pending' ELSE 'live' END, article AND enabled
     FROM (SELECT ${automaticCopiesForWrite} AS enabled) AS preference
     CROSS JOIN jsonb_to_recordset($1::jsonb) AS b(
       collection_id uuid, url text, digest text, domain text, title text, tags text[], notes text,
       saved_at timestamptz, unread boolean, article boolean
     )
     ORDER BY digest
     ON CONFLICT (owner_id, url_digest) DO NOTHING`,
      [JSON.stringify(rows)],
    );
    return result.rowCount ?? 0;
  });
}
