import { dev } from "$app/env";
import { error, fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { deleteMemberAccount } from "#lib/server/account-deletion.ts";
import {
  accountCookieOptions,
  ceremonyCookie,
  sessionCookie,
} from "#lib/server/accounts.ts";
import { database } from "#lib/server/db.ts";
import { activeSessions, revokeOtherSessions } from "#lib/server/sessions.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals }) => {
  const account = locals.account;
  if (!account) error(401, "Sign in to Bookmarkable.");
  const { rows } = await database().query<{ count: number; bytes: number }>(
    `SELECT (SELECT count(*)::int FROM app_passkeys WHERE user_id = $1) AS count,
        coalesce((SELECT bytes FROM capture_storage WHERE owner_id = $1), 0)::float8 AS bytes`,
    [account.id],
  );
  const sessions = await activeSessions(account);
  return {
    account,
    passkeys: rows[0].count,
    captureBytes: rows[0].bytes,
    sessions,
  };
};

export const actions: Actions = {
  revokeSession: async ({ locals, request }) => {
    const account = locals.account;
    if (!account?.sessionId) error(404, "Page not found.");
    const target = (await request.formData()).get("session");
    const id = bookmarkId.safeParse(target);
    if (target !== "other" && !id.success) {
      return fail(400, { sessionError: "Invalid session." });
    }
    const count = await revokeOtherSessions(account, id.data);
    return {
      sessionMessage: count
        ? `Signed out ${count} other ${count === 1 ? "session" : "sessions"}.`
        : "No matching active sessions.",
    };
  },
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
    const options = accountCookieOptions(dev, url);
    cookies.delete(sessionCookie(options.secure), options);
    cookies.delete(ceremonyCookie(options.secure), options);
    redirect(303, "/login");
  },
};
