import { database } from "./db.ts";

export async function deleteMemberAccount(id: string) {
  return (
    (await deleteAccounts(
      "id = $1 AND role = 'member' AND disabled_at IS NULL FOR UPDATE",
      [id],
    )) === 1
  );
}

export function deleteDueMemberAccounts() {
  return deleteAccounts(
    `role = 'member' AND disabled_at IS NOT NULL AND deletion_scheduled_at <= now()
     ORDER BY deletion_scheduled_at, id LIMIT 20 FOR UPDATE SKIP LOCKED`,
  );
}

export async function updateDeletionSchedule(id: string, date: string | null) {
  const result = await database().query(
    `UPDATE app_users
     SET deletion_scheduled_at = $2::date::timestamp AT TIME ZONE 'UTC'
     WHERE id = $1 AND role = 'member' AND disabled_at IS NOT NULL
       AND ($2::date IS NULL OR ($2::date::timestamp AT TIME ZONE 'UTC') > now())`,
    [id, date],
  );
  return result.rowCount === 1;
}

async function deleteAccounts(selection: string, values: string[] = []) {
  const result = await database().query(
    `WITH eligible AS MATERIALIZED (
       SELECT id FROM app_users WHERE ${selection}
     ), deleted AS (
       DELETE FROM app_users WHERE id IN (SELECT id FROM eligible)
       RETURNING id
     ), cleared_challenges AS (
       DELETE FROM app_auth_challenges WHERE user_id IN (SELECT id FROM deleted)
     ), recorded AS (
       INSERT INTO account_deletions (user_id)
       SELECT id FROM deleted ON CONFLICT (user_id) DO NOTHING
     )
     SELECT id FROM deleted`,
    values,
  );
  return result.rowCount ?? 0;
}
