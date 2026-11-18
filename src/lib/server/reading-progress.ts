import { database } from "./db.ts";

export async function findReadingProgress(bookmarkId?: string) {
  const result = await database().query<{
    id: string;
    url: string;
    title: string;
    offset_px: number;
  }>(
    `SELECT b.id, b.url, coalesce(b.title_override, b.title) AS title, p.offset_px
     FROM reading_progress AS p JOIN bookmarks AS b ON b.id = p.bookmark_id
     WHERE p.version = b.latest_version AND b.read_at IS NULL AND b.archived_at IS NULL
       AND b.trashed_at IS NULL AND ($1::uuid IS NULL OR b.id = $1)`,
    [bookmarkId ?? null],
  );
  return result.rows[0] ?? null;
}

export async function saveReadingProgress(
  id: string,
  version: number,
  offset: number,
) {
  await database().query(
    `INSERT INTO reading_progress (bookmark_id, version, offset_px)
     SELECT id, $2, $3 FROM bookmarks
     WHERE id = $1 AND latest_version = $2 AND read_at IS NULL
       AND archived_at IS NULL AND trashed_at IS NULL AND article_html IS NOT NULL
     ON CONFLICT (singleton) DO UPDATE SET bookmark_id = excluded.bookmark_id,
       version = excluded.version, offset_px = excluded.offset_px`,
    [id, version, offset],
  );
}
