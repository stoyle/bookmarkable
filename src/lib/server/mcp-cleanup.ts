import { goneCaptureCodes } from "../library-health.ts";
import { createHash } from "node:crypto";
import { classifyPrivateLink, privateDomains } from "./private-links.ts";
import { libraryQuery, withLibraryWrite } from "./library-db.ts";

// Review the most recent job of either kind. Imports may only have metadata
// checks. A pending job, newer success or unrelated failure supersedes a 404.
const unprotected = `
 b.trashed_at IS NULL AND b.capture_state IN ('live','unavailable')
 AND b.latest_version IS NULL AND NOT b.starred AND b.notes=''
 AND NOT EXISTS (SELECT FROM bookmark_highlights h WHERE h.bookmark_id=b.id)
 AND NOT EXISTS (SELECT FROM bookmark_versions v WHERE v.bookmark_id=b.id)
 AND NOT EXISTS (SELECT FROM jobs pending WHERE pending.bookmark_id=b.id AND pending.state IN ('queued','running'))
`;
const latestJob = `(SELECT latest.id FROM jobs latest WHERE latest.bookmark_id=b.id
    AND latest.type IN ('article_capture','bookmark_metadata')
    ORDER BY latest.finished_at DESC NULLS FIRST, latest.created_at DESC,latest.id LIMIT 1)`;
const eligible = `${unprotected} AND j.id=${latestJob}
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
    items: result.rows
      .slice(0, 25)
      .map(({ position: _position, ...item }) => item),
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

interface Candidate {
  id: string;
  url: string;
  title: string | null;
  revision: string;
  failure: string | null;
  position: { at: string; id: string };
}

// Keep PostgreSQL timestamp precision and bind the review to both row versions.
const candidates = `SELECT b.id,b.url,coalesce(b.title_override,b.title) AS title,
  concat_ws(':',b.xmin,j.id,j.xmin) AS revision,
  CASE WHEN j.state='failed' AND j.finished_at IS NOT NULL
    AND (b.last_checked_at IS NULL OR b.last_checked_at<=j.finished_at)
    THEN j.error_code END AS failure,
  json_build_object('at',b.saved_at,'id',b.id) AS position
  FROM bookmarks b LEFT JOIN jobs j ON j.id=${latestJob}
  WHERE ${unprotected}`;

function privateReview(row: Candidate, domains: string[]) {
  const match = classifyPrivateLink(row.url, row.title, row.failure, domains);
  if (!match) return;
  const fingerprint = createHash("sha256")
    .update(JSON.stringify([row.id, row.revision, match.reasons]))
    .digest("hex");
  return {
    ...match,
    id: row.id,
    savedAt: row.position.at,
    review: row.id + ":" + fingerprint,
  };
}

export async function reviewPrivateLinks(
  importsOnly: boolean,
  cursor?: Candidate["position"],
) {
  const domains = privateDomains();
  const { rows } = await libraryQuery<Candidate>(
    `${candidates}
    AND (NOT $1::boolean OR b.added_via='import')
    AND ($2::timestamptz IS NULL OR b.saved_at<$2 OR (b.saved_at=$2 AND b.id>$3::uuid))
    ORDER BY b.saved_at DESC,b.id LIMIT 251`,
    [importsOnly, cursor?.at ?? null, cursor?.id ?? null],
  );
  const items = [];
  let scanned = 0;
  for (const row of rows) {
    if (scanned === 250 || items.length === 25) break;
    scanned++;
    const item = privateReview(row, domains);
    if (item) items.push(item);
  }
  return {
    items,
    scanned,
    nextCursor: scanned < rows.length ? rows[scanned - 1].position : null,
  };
}

export function trashPrivateLink(review: string) {
  const [id] = review.split(":");
  return withLibraryWrite(async (client) => {
    const {
      rows: [row],
    } = await client.query<Candidate>(
      `${candidates} AND b.id=$1 FOR UPDATE OF b`,
      [id],
    );
    if (!row || privateReview(row, privateDomains())?.review !== review) {
      return { moved: false };
    }
    const result = await client.query(
      `WITH checked AS (${candidates} AND b.id=$1)
      UPDATE bookmarks SET trashed_at=now() FROM checked
      WHERE bookmarks.id=checked.id AND checked.revision=$2`,
      [id, row.revision],
    );
    return result.rowCount === 1
      ? {
          moved: true,
          id,
          undo: "Restore from Trash within 24 hours unless emptied sooner.",
        }
      : { moved: false };
  });
}
