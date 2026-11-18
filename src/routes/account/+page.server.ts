import { error } from "@sveltejs/kit";
import { database } from "#lib/server/db.ts";
import type { PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
  const account = locals.account;
  if (!account) error(401, "Sign in to Bookmarkable.");
  const { rows } = await database().query<{ count: number }>(
    "SELECT count(*)::int AS count FROM app_passkeys WHERE user_id = $1",
    [account.id],
  );
  return { account, passkeys: rows[0].count };
};
