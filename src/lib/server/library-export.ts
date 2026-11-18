import { database } from "./db.ts";

const sections = {
  savedSearches:
    "SELECT id, name, path, created_at FROM saved_searches ORDER BY created_at, id",
  bookmarks: `SELECT id, url, domain, title, title_override, byline, excerpt,
      notes, tags, saved_at, read_at, archived_at, trashed_at, capture_state,
      latest_version, last_checked_at, last_check_changed, thumbnail_url
    FROM bookmarks
    WHERE trashed_at IS NULL OR trashed_at > now() - interval '24 hours'
    ORDER BY saved_at, id`,
  versions: `SELECT v.bookmark_id, v.version, v.captured_at, v.title,
      v.byline, v.article_html, v.article_text, v.original_html
    FROM bookmark_versions AS v JOIN bookmarks AS b ON b.id = v.bookmark_id
    WHERE b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours'
    ORDER BY v.bookmark_id, v.version`,
  highlights:
    `SELECT h.id, h.bookmark_id, h.version, h.start_offset, h.end_offset, h.quote, h.note, h.created_at
    FROM bookmark_highlights AS h JOIN bookmarks AS b ON b.id = h.bookmark_id
    WHERE b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours'
    ORDER BY h.bookmark_id, h.created_at, h.id`,
  readingProgress:
    `SELECT p.bookmark_id, p.version, p.offset_px, p.extent_px, p.layout, p.updated_at
    FROM reading_progress AS p JOIN bookmarks AS b ON b.id = p.bookmark_id
    WHERE b.trashed_at IS NULL OR b.trashed_at > now() - interval '24 hours'`,
};

export async function* libraryExport() {
  const client = await database().connect();
  let finished = false;
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    yield `{"format":"bookmarkable","schemaVersion":1,"exportedAt":"${
      new Date().toISOString()
    }"`;
    for (const [section, query] of Object.entries(sections)) {
      await client.query(`DECLARE export_rows NO SCROLL CURSOR FOR ${query}`);
      yield `,\n"${section}":[`;
      let separator = "";
      for (;;) {
        const { rows } = await client.query("FETCH FORWARD 8 FROM export_rows");
        for (const row of rows) {
          yield separator + JSON.stringify(row);
          separator = ",\n";
        }
        if (rows.length < 8) break;
      }
      await client.query("CLOSE export_rows");
      yield "]";
    }
    await client.query("COMMIT");
    finished = true;
    yield "}\n";
  } finally {
    try {
      if (!finished) await client.query("ROLLBACK");
      client.release();
    } catch {
      client.release(true);
    }
  }
}
