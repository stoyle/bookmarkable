import { libraryQuery, withLibraryWrite } from "./library-db.ts";
import { database } from "./db.ts";

export const captureConcurrency = 4;

// Hold the preference until the new job commits so that turning it off
// can also cancel saves and imports that raced with the change.
export const automaticCopiesForWrite = `EXISTS (
  SELECT FROM import_capture_control WHERE automatic_copies FOR SHARE
)`;

export async function automaticCopiesEnabled() {
  const { rows } = await libraryQuery<{ enabled: boolean }>(
    "SELECT EXISTS (SELECT FROM import_capture_control WHERE automatic_copies) AS enabled",
  );
  return rows[0].enabled;
}

export async function setAutomaticCopies(enabled: boolean) {
  await withLibraryWrite(async (client) => {
    await client.query(
      `INSERT INTO import_capture_control (automatic_copies) VALUES ($1)
       ON CONFLICT (owner_id) DO UPDATE SET automatic_copies = excluded.automatic_copies
       WHERE import_capture_control.automatic_copies IS DISTINCT FROM excluded.automatic_copies`,
      [enabled],
    );
    if (enabled) return;
    await client.query(
      `WITH stopped AS (
         UPDATE bookmarks AS b SET capture_state = 'live', import_capture = false,
           claimed_at = NULL, claim_id = NULL
         FROM jobs AS j WHERE j.bookmark_id = b.id AND j.type = 'article_capture'
           AND j.source IN ('save', 'import') AND j.state IN ('queued', 'running')
           AND b.capture_state IN ('pending', 'fetching') AND b.latest_version IS NULL
         RETURNING j.id
       )
       UPDATE jobs AS j SET state = 'failed', claim_id = NULL, finished_at = now(),
         error_code = 'automatic_copy_disabled'
       FROM stopped WHERE j.id = stopped.id AND j.state IN ('queued', 'running')`,
    );
  });
}

export async function queueOpenedArticle(id: string) {
  const result = await libraryQuery(
    `WITH eligible AS (
       UPDATE bookmarks SET capture_state = 'pending'
       WHERE id = $1 AND capture_state = 'live' AND trashed_at IS NULL
         AND latest_version IS NULL AND last_removed_version IS NULL
         AND ${automaticCopiesForWrite}
       RETURNING id
     )
     INSERT INTO jobs (type, bookmark_id, source, requested_at)
     SELECT 'article_capture', id, 'save', now() FROM eligible`,
    [id],
  );
  return result.rowCount === 1;
}

interface CaptureJob {
  id: string;
  type: "article_capture" | "bookmark_metadata";
  url: string;
  claim_id: string;
  job_id: string;
  owner_id: string;
  latest_version: number | null;
}

interface ImportCaptureStatus {
  paused: boolean;
  pending: number;
  fetching: number;
  ready: number;
  unavailable: number;
}

export async function importCaptureStatus() {
  const result = await libraryQuery<ImportCaptureStatus>(
    `SELECT coalesce((SELECT paused FROM import_capture_control), false) AS paused, counts.*
     FROM (
       SELECT count(*) FILTER (WHERE j.state = 'queued')::int AS pending,
         count(*) FILTER (WHERE j.state = 'running')::int AS fetching,
         count(*) FILTER (WHERE j.state = 'succeeded')::int AS ready,
         count(*) FILTER (WHERE j.state = 'failed')::int AS unavailable
       FROM jobs AS j JOIN bookmarks AS b ON b.id = j.bookmark_id
       WHERE j.type = 'article_capture' AND j.source = 'import' AND b.trashed_at IS NULL
     ) AS counts`,
  );
  return result.rows[0];
}

export async function hasImportCaptureWork() {
  const result = await libraryQuery<{ active: boolean }>(
    `SELECT EXISTS (
       SELECT FROM jobs AS j JOIN bookmarks AS b ON b.id = j.bookmark_id
       WHERE j.type = 'article_capture' AND j.source = 'import'
         AND j.state IN ('queued', 'running') AND b.trashed_at IS NULL
     ) AS active`,
  );
  return result.rows[0].active;
}

export async function setImportCapturePaused(paused: boolean) {
  await libraryQuery(
    `WITH locked AS MATERIALIZED (SELECT pg_advisory_xact_lock(81325734))
     INSERT INTO import_capture_control (paused) SELECT $1 FROM locked
     ON CONFLICT (owner_id) DO UPDATE SET paused = excluded.paused
       WHERE import_capture_control.paused IS DISTINCT FROM excluded.paused`,
    [paused],
  );
}

export async function prioritizeCapture(id: string) {
  const result = await libraryQuery(
    `UPDATE jobs AS j SET requested_at = now()
     FROM bookmarks AS b
     WHERE j.bookmark_id = $1 AND b.id = j.bookmark_id
       AND j.type = 'article_capture' AND j.state = 'queued'
       AND j.requested_at IS NULL AND b.capture_state = 'pending' AND b.trashed_at IS NULL`,
    [id],
  );
  return result.rowCount === 1;
}

export async function claimCapture(includeMetadata = false) {
  const client = await database().connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    // This short lock makes the active-count, hostname and pause checks atomic
    // across worker processes. It is released before fetching a page.
    await client.query("SELECT pg_advisory_xact_lock(81325734)");
    await client.query(
      `WITH expired AS (
         UPDATE bookmarks AS b SET claimed_at = NULL, claim_id = NULL,
           capture_state = CASE WHEN j.source = 'import' THEN 'unavailable' ELSE 'pending' END,
           last_checked_at = CASE WHEN j.source = 'import' THEN j.started_at ELSE b.last_checked_at END,
           last_check_changed = CASE WHEN j.source = 'import' THEN NULL ELSE b.last_check_changed END
         FROM jobs AS j WHERE j.type = 'article_capture' AND j.state = 'running'
           AND j.started_at < now() - interval '2 minutes' AND b.claim_id = j.claim_id AND b.id = j.bookmark_id
         RETURNING j.id
       )
       UPDATE jobs AS j SET claim_id = NULL,
         state = CASE WHEN source = 'import' THEN 'failed' ELSE 'queued' END,
         finished_at = CASE WHEN source = 'import' THEN now() END,
         error_code = CASE WHEN source = 'import' THEN 'interrupted' END
       FROM expired WHERE j.id = expired.id`,
    );
    if (includeMetadata) {
      await client.query(
        `UPDATE jobs SET state = 'failed', claim_id = NULL, finished_at = now(), error_code = 'interrupted'
         WHERE type = 'bookmark_metadata' AND state = 'running'
           AND started_at < now() - interval '2 minutes'`,
      );
    }
    const result = await client.query<CaptureJob & { source: string | null }>(
      `WITH next AS (
         SELECT j.id AS job_id, b.id, b.url, b.owner_id, b.latest_version, j.type, j.source
         FROM jobs AS j JOIN bookmarks AS b ON b.id = j.bookmark_id
         JOIN app_users AS owner ON owner.id = b.owner_id AND owner.disabled_at IS NULL
         LEFT JOIN import_capture_control AS control ON control.owner_id = b.owner_id
         WHERE j.state = 'queued' AND b.trashed_at IS NULL
           AND ((j.type = 'article_capture' AND b.capture_state = 'pending'
             AND (j.source <> 'import' OR (j.started_at IS NULL AND (NOT coalesce(control.paused, false) OR j.requested_at IS NOT NULL))))
             OR ($2::boolean AND j.type = 'bookmark_metadata'))
           AND (SELECT count(*) FROM jobs WHERE type IN ('article_capture', 'bookmark_metadata') AND state = 'running') < $1
           AND NOT EXISTS (
             SELECT FROM jobs AS active JOIN bookmarks AS other ON other.id = active.bookmark_id
             WHERE active.type IN ('article_capture', 'bookmark_metadata') AND other.domain = b.domain
               AND (active.state = 'running' OR
                 (j.source = 'import' AND j.requested_at IS NULL AND active.started_at > now() - interval '1 minute')
                 OR (j.type = 'bookmark_metadata' AND active.started_at > now() - interval '10 seconds'))
           )
         ORDER BY (j.type <> 'article_capture'), j.requested_at ASC NULLS LAST,
           (j.source = 'import'),
           CASE WHEN j.type = 'bookmark_metadata' THEN j.created_at END DESC, j.created_at, j.id
         LIMIT 1 FOR UPDATE OF b SKIP LOCKED FOR SHARE OF owner SKIP LOCKED
       )
       UPDATE jobs AS j SET state = 'running', started_at = now(), claim_id = gen_random_uuid()
       FROM next WHERE j.id = next.job_id
       RETURNING next.id, next.url, j.claim_id, next.job_id, next.type, next.source, next.owner_id, next.latest_version`,
      [captureConcurrency, includeMetadata],
    );
    const job = result.rows[0];
    if (job?.type === "article_capture") {
      await client.query(
        `UPDATE bookmarks SET capture_state = 'fetching', claimed_at = now(), claim_id = $2,
           import_attempted_at = CASE WHEN $3 THEN now() ELSE import_attempted_at END
         WHERE id = $1`,
        [job.id, job.claim_id, job.source === "import"],
      );
    }
    await client.query("COMMIT");
    return job;
  } catch (error) {
    try {
      await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    throw error;
  } finally {
    client.release(discard);
  }
}
