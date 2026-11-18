import { JSDOM } from "jsdom";
import pg from "pg";
import { articleThumbnail } from "../src/lib/server/thumbnail.ts";

const connectionString = Deno.env.get("DATABASE_URL");
if (!connectionString) {
  throw new Error("Set DATABASE_URL before backfilling thumbnails.");
}

const db = new pg.Client({ connectionString });
await db.connect();
let lastId: string | null = null;
let updated = 0;
try {
  while (true) {
    const result: pg.QueryResult<
      { id: string; url: string; version: number; article_html: string }
    > = await db
      .query(
        `SELECT b.id, b.url, v.version, v.article_html FROM bookmarks AS b
         JOIN bookmark_versions AS v ON v.bookmark_id = b.id AND v.version = b.latest_version
         WHERE b.thumbnail_url IS NULL AND v.article_html LIKE '%<img %'
           AND ($1::uuid IS NULL OR b.id > $1)
         ORDER BY b.id LIMIT 50`,
        [lastId],
      );
    if (!result.rows.length) break;

    for (const bookmark of result.rows) {
      lastId = bookmark.id;
      const thumbnail = articleThumbnail(
        JSDOM.fragment(bookmark.article_html),
        bookmark.url,
      );
      if (!thumbnail) continue;
      const change = await db.query(
        `UPDATE bookmarks SET thumbnail_url = $2
         WHERE id = $1 AND thumbnail_url IS NULL AND latest_version = $3`,
        [bookmark.id, thumbnail, bookmark.version],
      );
      updated += change.rowCount ?? 0;
    }
  }
} finally {
  await db.end();
}
console.log(`Backfilled ${updated} bookmark thumbnails.`);
