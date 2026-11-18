import { JSDOM } from "jsdom";
import type { ReaderHighlight } from "../bookmark-input.ts";
import { database } from "./db.ts";

interface SavedHighlight {
  id: string;
  version: number | null;
  start_offset: number | null;
  end_offset: number | null;
  quote: string;
  note: string;
}

export async function listHighlights(id: string) {
  const result = await database().query<SavedHighlight>(
    `SELECT id, version, start_offset, end_offset, quote, note FROM bookmark_highlights
     WHERE bookmark_id = $1 ORDER BY created_at, id`,
    [id],
  );
  return result.rows;
}

export async function saveHighlight(
  id: string,
  quote: string,
  anchor?: ReaderHighlight,
) {
  const db = database();
  if (anchor) {
    const current = await db.query<{ article_html: string | null }>(
      "SELECT article_html FROM bookmark_versions WHERE bookmark_id = $1 AND version = $2",
      [id, anchor.version],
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

  const result = await db.query(
    `INSERT INTO bookmark_highlights (bookmark_id, quote, version, start_offset, end_offset)
     SELECT id, $2, $3, $4, $5 FROM bookmarks
     WHERE id = $1 AND trashed_at IS NULL FOR UPDATE
     ON CONFLICT DO NOTHING RETURNING id`,
    [
      id,
      quote,
      anchor?.version ?? null,
      anchor?.start ?? null,
      anchor?.end ?? null,
    ],
  );
  if (result.rowCount) return true;
  const existing = await db.query(
    `SELECT FROM bookmark_highlights AS h JOIN bookmarks AS b ON b.id = h.bookmark_id
     WHERE h.bookmark_id = $1 AND b.trashed_at IS NULL AND h.quote = $2
     AND h.version IS NOT DISTINCT FROM $3 AND h.start_offset IS NOT DISTINCT FROM $4
     AND h.end_offset IS NOT DISTINCT FROM $5`,
    [
      id,
      quote,
      anchor?.version ?? null,
      anchor?.start ?? null,
      anchor?.end ?? null,
    ],
  );
  return Boolean(existing.rowCount);
}

export async function removeHighlight(id: string, highlightId: string) {
  const result = await database().query(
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
  const result = await database().query(
    `WITH active AS (
      SELECT id FROM bookmarks WHERE id = $1 AND trashed_at IS NULL FOR UPDATE
    )
    UPDATE bookmark_highlights AS h SET note = $3
    FROM active WHERE h.bookmark_id = active.id AND h.id = $2`,
    [id, highlightId, note],
  );
  return result.rowCount === 1;
}
