import { database } from "./db.ts";

export async function deleteMemberAccount(id: string) {
  const result = await database().query(
    `WITH deleted AS (
       DELETE FROM app_users WHERE id = $1 AND role = 'member' AND disabled_at IS NULL
       RETURNING id
     ), cleared_challenges AS (
       DELETE FROM app_auth_challenges WHERE user_id IN (SELECT id FROM deleted)
     ), recorded AS (
       INSERT INTO account_deletions (user_id)
       SELECT id FROM deleted ON CONFLICT (user_id) DO NOTHING
     )
     SELECT id FROM deleted`,
    [id],
  );
  return result.rowCount === 1;
}
