import { database } from "./db.ts";

interface CaptureJob {
  id: string;
  url: string;
  claim_id: string;
}

interface ImportCaptureStatus {
  paused: boolean;
  pending: number;
  fetching: number;
  ready: number;
  unavailable: number;
}

export async function importCaptureStatus() {
  const result = await database().query<ImportCaptureStatus>(
    `SELECT paused, counts.*
     FROM import_capture_control CROSS JOIN (
       SELECT count(*) FILTER (WHERE capture_state = 'pending')::int AS pending,
         count(*) FILTER (WHERE capture_state = 'fetching')::int AS fetching,
         count(*) FILTER (WHERE capture_state = 'ready')::int AS ready,
         count(*) FILTER (WHERE capture_state = 'unavailable')::int AS unavailable
       FROM bookmarks WHERE import_capture AND trashed_at IS NULL
     ) AS counts`,
  );
  return result.rows[0];
}

export async function hasImportCaptureWork() {
  const result = await database().query<{ active: boolean }>(
    `SELECT EXISTS (
       SELECT FROM bookmarks WHERE import_capture AND trashed_at IS NULL
         AND capture_state IN ('pending', 'fetching')
     ) AS active`,
  );
  return result.rows[0].active;
}

export async function setImportCapturePaused(paused: boolean) {
  await database().query(
    "UPDATE import_capture_control SET paused = $1 WHERE paused IS DISTINCT FROM $1",
    [paused],
  );
}

export async function claimCapture() {
  const db = database();
  const result = await db.query<CaptureJob>(
    `WITH next AS (
      SELECT id FROM bookmarks
      WHERE trashed_at IS NULL AND NOT import_capture AND (capture_state = 'pending'
        OR (capture_state = 'fetching' AND claimed_at < now() - interval '2 minutes'))
      ORDER BY saved_at LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE bookmarks AS b
    SET capture_state = 'fetching', claimed_at = now(), claim_id = gen_random_uuid()
    FROM next WHERE b.id = next.id RETURNING b.id, b.url, b.claim_id`,
  );
  if (result.rows[0]) return result.rows[0];
  return claimImportedCapture();
}

async function claimImportedCapture() {
  const client = await database().connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    // The pause action uses the same row. Once it commits, no other worker
    // can claim a job until the queue resumes.
    const control = await client.query<{ paused: boolean }>(
      "SELECT paused FROM import_capture_control FOR UPDATE SKIP LOCKED",
    );
    if (!control.rows[0]) {
      await client.query("COMMIT");
      return;
    }
    await client.query(
      `UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL,
         last_checked_at = import_attempted_at, last_check_changed = NULL
       WHERE import_capture AND capture_state = 'fetching' AND claimed_at < now() - interval '2 minutes'`,
    );
    if (control.rows[0].paused) {
      await client.query("COMMIT");
      return;
    }
    const result = await client.query<CaptureJob>(
      `WITH next AS (
        SELECT pending.id FROM bookmarks AS pending
        WHERE pending.import_capture AND pending.capture_state = 'pending'
          AND pending.trashed_at IS NULL AND pending.import_attempted_at IS NULL
          AND NOT EXISTS (
            SELECT FROM bookmarks WHERE import_attempted_at > now() - interval '5 seconds'
          )
          AND NOT EXISTS (
            SELECT FROM bookmarks WHERE import_capture AND capture_state = 'fetching'
          )
          AND NOT EXISTS (
            SELECT FROM bookmarks AS recent
            WHERE recent.domain = pending.domain AND recent.import_attempted_at > now() - interval '1 minute'
          )
        ORDER BY pending.saved_at, pending.id LIMIT 1 FOR UPDATE OF pending SKIP LOCKED
      )
      UPDATE bookmarks AS b SET capture_state = 'fetching', claimed_at = now(),
        import_attempted_at = now(), claim_id = gen_random_uuid()
      FROM next WHERE b.id = next.id RETURNING b.id, b.url, b.claim_id`,
    );
    await client.query("COMMIT");
    return result.rows[0];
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
