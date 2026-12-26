import { liveProgressVersion } from "../reading-progress.ts";
import type { ReaderStyle } from "../reader-style.ts";
import { libraryQuery } from "./library-db.ts";

export async function findReadingProgress(bookmarkId?: string) {
  const result = await libraryQuery<{
    id: string;
    url: string;
    title: string;
    offset_px: number;
    layout: ReaderStyle;
  }>(
    `SELECT b.id, b.url, coalesce(b.title_override, b.title) AS title, p.offset_px, p.layout
     FROM reading_progress AS p JOIN bookmarks AS b ON b.id = p.bookmark_id
     WHERE p.version = coalesce(b.latest_version, $2) AND b.read_at IS NULL
       AND b.trashed_at IS NULL AND p.offset_px >= 120 AND ($1::uuid IS NULL OR b.id = $1)
     ORDER BY p.updated_at DESC LIMIT 1`,
    [bookmarkId ?? null, liveProgressVersion],
  );
  return result.rows[0] ?? null;
}

export async function readingPositions(bookmarkId: string, version: number) {
  const { rows } = await libraryQuery<{
    layout: ReaderStyle;
    offset: number;
    extent: number | null;
  }>(
    `SELECT layout, offset_px AS offset, extent_px AS extent
     FROM reading_progress WHERE bookmark_id = $1 AND version = $2`,
    [bookmarkId, version],
  );
  return rows;
}

export async function saveReadingProgress(
  id: string,
  version: number,
  offset: number,
  layout: ReaderStyle = "reader",
  extent: number | null = null,
  observedAt: number | null = null,
) {
  // Explicit observations are ordered on the browser/application timeline.
  // A separate database clock can lag behind a later, untimestamped save.
  const timestamp =
    observedAt ??
    Math.round((performance.timeOrigin + performance.now()) * 1000);
  await libraryQuery(
    `INSERT INTO reading_progress (bookmark_id, version, offset_px, layout, extent_px, observed_at)
     SELECT b.id, $2, $3, $4, $5, $7
     FROM bookmarks AS b LEFT JOIN bookmark_versions AS v
       ON v.bookmark_id = b.id AND v.version = $2
     WHERE b.id = $1 AND b.read_at IS NULL AND b.trashed_at IS NULL
       AND (($2 = $6 AND b.latest_version IS NULL AND $4 = 'reader') OR
         (v.version > coalesce(b.last_removed_version, 0) AND
          CASE WHEN $4 = 'reader' THEN v.article_html IS NOT NULL ELSE v.original_html IS NOT NULL END))
     FOR SHARE OF b
     ON CONFLICT (bookmark_id, version, layout) DO UPDATE
       SET offset_px = excluded.offset_px, extent_px = excluded.extent_px, updated_at = now(),
           observed_at = excluded.observed_at
       WHERE reading_progress.observed_at IS NULL OR reading_progress.observed_at < excluded.observed_at`,
    [id, version, offset, layout, extent, liveProgressVersion, timestamp],
  );
}
