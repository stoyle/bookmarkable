import type { Account } from "./accounts.ts";
import { database } from "./db.ts";

export async function listPasskeys(userId: string) {
  const { rows } = await database().query<{
    management_id: string;
    browser_label: string | null;
    created_at: Date;
    last_used_at: Date | null;
  }>(
    `SELECT management_id, browser_label, created_at, last_used_at
     FROM app_passkeys WHERE user_id = $1 ORDER BY created_at, management_id`,
    [userId],
  );
  return rows;
}

export async function removePasskey(account: Account, keyId: string) {
  if (!account.sessionId || !account.recent) return false;
  const client = await database().connect();
  let discard = false;
  try {
    await client.query("BEGIN");
    await client.query("SELECT id FROM app_users WHERE id = $1 FOR UPDATE", [
      account.id,
    ]);
    const removed = await client.query(
      `DELETE FROM app_passkeys WHERE user_id = $1 AND management_id = $2
       AND EXISTS (SELECT FROM app_passkeys WHERE user_id = $1 AND management_id <> $2)
       AND EXISTS (SELECT FROM app_sessions AS s JOIN app_users AS u ON u.id = s.user_id
         WHERE s.id = $3 AND s.user_id = $1 AND u.disabled_at IS NULL
           AND s.expires_at > now() AND s.authenticated_at > now() - interval '5 minutes')`,
      [account.id, keyId, account.sessionId],
    );
    if (removed.rowCount) {
      await client.query("DELETE FROM app_sessions WHERE user_id = $1", [
        account.id,
      ]);
    }
    await client.query("COMMIT");
    return removed.rowCount === 1;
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
