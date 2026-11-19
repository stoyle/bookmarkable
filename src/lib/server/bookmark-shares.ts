import type { SharedBookmark } from "../shared-bookmark.ts";
import { database } from "./db.ts";
import { libraryQuery } from "./library-db.ts";

export async function previewShare(
  bookmarkId: string,
  selected: string[],
  notes: string[],
) {
  const { rows: [draft] } = await libraryQuery<SharedBookmark & { id: string }>(
    `WITH active AS MATERIALIZED (
       SELECT id, url FROM bookmarks WHERE id = $1 AND trashed_at IS NULL FOR SHARE
     ), selection AS (
       SELECT count(*) AS count, coalesce(jsonb_agg(jsonb_build_object(
         'quote', h.quote,
         'note', CASE WHEN h.id = ANY($3::uuid[]) THEN nullif(h.note, '') END
       ) ORDER BY h.created_at, h.id), '[]'::jsonb) AS passages
       FROM bookmark_highlights AS h JOIN active ON h.bookmark_id = active.id
       WHERE h.id = ANY($2::uuid[])
     )
     INSERT INTO bookmark_shares (bookmark_id, source_url, passages)
     SELECT active.id, active.url, selection.passages FROM active CROSS JOIN selection
     WHERE selection.count = cardinality($2::uuid[]) AND active.url ~ '^https?://'
     ON CONFLICT (bookmark_id) WHERE published_at IS NULL DO UPDATE
     SET id = gen_random_uuid(), source_url = EXCLUDED.source_url, passages = EXCLUDED.passages
     RETURNING id, source_url, passages`,
    [bookmarkId, selected, notes],
  );
  return draft;
}

export async function publishShare(bookmarkId: string, draft: string) {
  const { rows: [result] } = await libraryQuery<{ published: boolean }>(
    "SELECT publish_bookmark_share($1, $2) AS published",
    [bookmarkId, draft],
  );
  return result.published;
}

export async function listShares(bookmarkId: string) {
  const { rows } = await libraryQuery<{
    id: string;
    published_at: Date;
    count: number;
  }>(
    `SELECT id, published_at, jsonb_array_length(passages) AS count
     FROM bookmark_shares WHERE bookmark_id = $1 AND published_at IS NOT NULL
     ORDER BY published_at DESC, id`,
    [bookmarkId],
  );
  return rows;
}

export async function revokeShare(bookmarkId: string, share: string) {
  const result = await libraryQuery(
    "DELETE FROM bookmark_shares WHERE bookmark_id = $1 AND id = $2 AND published_at IS NOT NULL",
    [bookmarkId, share],
  );
  return result.rowCount === 1;
}

export async function readSharedBookmark(token: string) {
  const { rows: [share] } = await database().query<SharedBookmark>(
    `SELECT s.source_url, s.passages FROM bookmark_shares AS s
     JOIN bookmarks AS b ON b.id = s.bookmark_id AND b.owner_id = s.owner_id
     JOIN app_users AS u ON u.id = s.owner_id
     WHERE s.id = $1 AND s.published_at IS NOT NULL
       AND b.trashed_at IS NULL AND u.disabled_at IS NULL`,
    [token],
  );
  return share;
}
