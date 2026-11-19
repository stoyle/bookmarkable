import { error, fail, redirect } from "@sveltejs/kit";
import { deleteMemberAccount } from "#lib/server/account-deletion.ts";
import { ceremonyCookie, sessionCookie } from "#lib/server/accounts.ts";
import { database } from "#lib/server/db.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
  const account = locals.account;
  if (!account) error(401, "Sign in to Bookmarkable.");
  const { rows } = await database().query<{ count: number; bytes: number }>(
    `SELECT (SELECT count(*)::int FROM app_passkeys WHERE user_id = $1) AS count,
        coalesce((SELECT bytes FROM capture_storage WHERE owner_id = $1), 0)::float8 AS bytes`,
    [account.id],
  );
  return { account, passkeys: rows[0].count, captureBytes: rows[0].bytes };
};

export const actions: Actions = {
  delete: async ({ locals, request, cookies, url }) => {
    const account = locals.account;
    if (!account || account.development || account.role !== "member") {
      error(404, "Page not found.");
    }
    if (!account.recent) {
      return fail(403, {
        error: "Sign in again before deleting your account.",
      });
    }
    const form = await request.formData();
    if (form.get("confirmation") !== "DELETE") {
      return fail(400, { error: "Type DELETE to confirm permanent deletion." });
    }
    if (!await deleteMemberAccount(account.id)) {
      return fail(409, { error: "This account is no longer available." });
    }
    const secure = url.protocol === "https:";
    cookies.delete(sessionCookie(secure), { path: "/", secure });
    cookies.delete(ceremonyCookie(secure), { path: "/", secure });
    redirect(303, "/login");
  },
};
