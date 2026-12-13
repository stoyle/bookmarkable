import { goneCaptureCodes } from "../library-health.ts";
import { libraryQuery } from "./library-db.ts";

// Review the most recent job of either kind. Imports may only have metadata
// checks. A pending job, newer success or unrelated failure supersedes a 404.
const eligible = `
 b.trashed_at IS NULL AND b.capture_state IN ('live','unavailable')
 AND b.latest_version IS NULL AND NOT b.starred AND b.notes=''
 AND NOT EXISTS (SELECT FROM bookmark_highlights h WHERE h.bookmark_id=b.id)
 AND NOT EXISTS (SELECT FROM bookmark_versions v WHERE v.bookmark_id=b.id)
 AND NOT EXISTS (SELECT FROM jobs pending WHERE pending.bookmark_id=b.id AND pending.state IN ('queued','running'))
 AND j.id=(SELECT latest.id FROM jobs latest WHERE latest.bookmark_id=b.id
    AND latest.type IN ('article_capture','bookmark_metadata')
    ORDER BY latest.finished_at DESC NULLS FIRST, latest.created_at DESC,latest.id LIMIT 1)
 AND j.state='failed' AND j.finished_at IS NOT NULL AND j.error_code=ANY($1::text[])
 AND (b.last_checked_at IS NULL OR b.last_checked_at<=j.finished_at)`;

export async function reviewGone(
  importsOnly: boolean,
  page: number,
  cursor?: { at: string; id: string },
) {
  const result = await libraryQuery<{
    id: string;
    title: string;
    url: string;
    tags: string[];
    added_via: string | null;
    error_code: string;
    checked_at: Date;
    type: string;
    review: string;
    position: { at: string; id: string };
  }>(
    `SELECT b.id,coalesce(b.title_override,b.title) AS title,b.url,b.tags,b.added_via,
 j.error_code,j.finished_at AS checked_at,j.type,
 j.id::text || ':' || b.xmin::text AS review, json_build_object('at',j.finished_at,'id',b.id) AS position
 FROM bookmarks b JOIN jobs j ON j.bookmark_id=b.id
 WHERE ${eligible} AND (NOT $2 OR b.added_via='import')
 AND ($4::timestamptz IS NULL OR j.finished_at<$4 OR (j.finished_at=$4 AND b.id>$5::uuid))
 ORDER BY j.finished_at DESC,b.id LIMIT 26 OFFSET $3`,
    [
      goneCaptureCodes,
      importsOnly,
      cursor ? 0 : 25 * (page - 1),
      cursor?.at ?? null,
      cursor?.id ?? null,
    ],
  );
  const hasNext = result.rows.length > 25;
  return {
    items: result.rows.slice(0, 25).map(({ position: _position, ...item }) =>
      item
    ),
    hasNext,
    nextCursor: hasNext ? result.rows[24].position : null,
  };
}

// Bind each review to the exact job and bookmark revision shown. PostgreSQL
// checks the target row again if the update waits behind another writer.
export async function trashReviewed(reviews: string[]) {
  const result = await libraryQuery<{ id: string; url: string }>(
    `
 UPDATE bookmarks b SET trashed_at=now() FROM jobs j
 WHERE j.bookmark_id=b.id AND j.id=ANY($2::uuid[])
 AND (j.id::text || ':' || b.xmin::text)=ANY($3::text[]) AND ${eligible}
 RETURNING b.id,b.url`,
    [goneCaptureCodes, reviews.map((r) => r.split(":")[0]), reviews],
  );
  return {
    moved: result.rows,
    skipped: reviews.length - result.rows.length,
    undo: "Restore from Trash within 24 hours unless emptied sooner.",
  };
}
