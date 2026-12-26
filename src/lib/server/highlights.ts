import { JSDOM } from "jsdom";
import type { LiveHighlight, ReaderHighlight } from "../bookmark-input.ts";
import { libraryQuery } from "./library-db.ts";

interface SavedHighlight {
  id: string;
  version: number | null;
  live_revision: string | null;
  start_offset: number | null;
  end_offset: number | null;
  quote: string;
  note: string;
}

export async function listHighlights(id: string) {
  const result = await libraryQuery<SavedHighlight>(
    `SELECT id, version, live_revision, start_offset, end_offset, quote, note FROM bookmark_highlights
     WHERE bookmark_id = $1 ORDER BY created_at, id`,
    [id],
  );
  return result.rows;
}

export async function saveHighlight(
  id: string,
  quote: string,
  anchor?: ReaderHighlight | LiveHighlight,
) {
  const version = anchor && "version" in anchor ? anchor.version : null;
  const revision = anchor && "revision" in anchor ? anchor.revision : null;
  if (anchor && version !== null) {
    const current = await libraryQuery<{ article_html: string | null }>(
      "SELECT article_html FROM bookmark_versions WHERE bookmark_id = $1 AND version = $2",
      [id, version],
    );
    const html = current.rows[0]?.article_html;
    if (
      !html ||
      JSDOM.fragment(html).textContent?.slice(anchor.start, anchor.end) !==
        quote
    ) {
      return false;
    }
  }

  const result = await libraryQuery(
    `INSERT INTO bookmark_highlights (bookmark_id, quote, version, start_offset, end_offset, live_revision)
     SELECT id, $2, $3, $4, $5, $6 FROM bookmarks
     WHERE id = $1 AND trashed_at IS NULL AND ($6::text IS NULL OR latest_version IS NULL)
       AND ($3::integer IS NULL OR $3 > coalesce(last_removed_version, 0)) FOR UPDATE
     ON CONFLICT (bookmark_id, version, live_revision, start_offset, end_offset, md5(quote))
       WHERE NOT detached DO SELECT WHERE bookmark_highlights.quote = excluded.quote
     RETURNING id`,
    [id, quote, version, anchor?.start ?? null, anchor?.end ?? null, revision],
  );
  return result.rowCount === 1;
}

export async function removeHighlight(id: string, highlightId: string) {
  const result = await libraryQuery(
    `DELETE FROM bookmark_highlights AS h USING bookmarks AS b
     WHERE h.id = $1 AND h.bookmark_id = $2 AND b.id = h.bookmark_id AND b.trashed_at IS NULL`,
    [highlightId, id],
  );
  return Boolean(result.rowCount);
}

export async function setHighlightNote(
  id: string,
  highlightId: string,
  note: string,
) {
  const result = await libraryQuery(
    `WITH active AS (
      SELECT id FROM bookmarks WHERE id = $1 AND trashed_at IS NULL FOR UPDATE
    )
    UPDATE bookmark_highlights AS h SET note = $3
    FROM active WHERE h.bookmark_id = active.id AND h.id = $2`,
    [id, highlightId, note],
  );
  return result.rowCount === 1;
}
