import { database } from "./db.ts";

interface CaptureJob {
  id: string;
  url: string;
  claim_id: string;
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
    // Serialize imported claims across app processes. A fresh statement after
    // locking sees the last committed attempt before checking the rate limits.
    const lock = await client.query<{ acquired: boolean }>(
      "SELECT pg_try_advisory_xact_lock(hashtextextended('bookmarkable:import-capture', 0)) AS acquired",
    );
    if (!lock.rows[0].acquired) {
      await client.query("COMMIT");
      return;
    }
    await client.query(
      `UPDATE bookmarks SET capture_state = 'unavailable', claimed_at = NULL, claim_id = NULL,
         last_checked_at = import_attempted_at, last_check_changed = NULL
       WHERE import_capture AND capture_state = 'fetching' AND claimed_at < now() - interval '2 minutes'`,
    );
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
