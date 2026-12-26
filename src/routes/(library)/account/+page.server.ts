import {
  clearLibraryCopies,
  deleteSavedArticles,
  libraryCleanupSummary,
} from "#lib/server/library-cleanup.ts";
import { connections, revokeConnection } from "#lib/server/mcp-auth.ts";
import { dev } from "$app/env";
import { error, fail, redirect } from "@sveltejs/kit";
import { bookmarkId } from "#lib/bookmark-input.ts";
import { deleteMemberAccount } from "#lib/server/account-deletion.ts";
import {
  automaticCopiesEnabled,
  setAutomaticCopies,
} from "#lib/server/capture-queue.ts";
import { ownStorageUsage } from "#lib/server/account-usage.ts";
import {
  accountCookieOptions,
  ceremonyCookie,
  developmentRoleCookie,
  sessionCookie,
} from "#lib/server/accounts.ts";
import { database } from "#lib/server/db.ts";
import { activeSessions, revokeOtherSessions } from "#lib/server/sessions.ts";
import { listPasskeys, removePasskey } from "#lib/server/passkey-management.ts";
import { securityEvent } from "#lib/server/security-events.ts";
import type { Actions, PageServerLoad } from "./$types";

export const load: PageServerLoad = async ({ locals, depends }) => {
  depends("app:library", "app:feeds");
  const account = locals.account;
  if (!account) error(401, "Sign in to Bookmarkable.");
  const [
    usage,
    { rows },
    sessions,
    passkeys,
    assistants,
    automaticCopies,
    cleanup,
  ] = await Promise.all([
    ownStorageUsage(),
    database().query<{ bytes: number }>(
      `SELECT coalesce((SELECT bytes FROM capture_storage WHERE owner_id = $1), 0)::float8 AS bytes`,
      [account.id],
    ),
    activeSessions(account),
    account.sessionId ? listPasskeys(account.id) : [],
    account.sessionId ? connections(account.id) : [],
    automaticCopiesEnabled(),
    libraryCleanupSummary(),
  ]);
  return {
    account,
    developmentRole: locals.developmentRole,
    passkeys,
    usage,
    captureBytes: rows[0].bytes,
    sessions,
    assistants,
    automaticCopies,
    cleanup,
  };
};

function requireCleanup(
  account: App.Locals["account"],
  request: Request,
  url: URL,
) {
  if (!account || request.headers.get("origin") !== url.origin) {
    error(403, "Sign in first.");
  }
  if (!account.recent) redirect(303, "/login?next=%2Faccount");
}

export const actions: Actions = {
  clearCopies: async ({ locals, request, url }) => {
    requireCleanup(locals.account, request, url);
    const form = await request.formData();
    const stamp = form.get("stamp");
    if (form.get("confirm") !== "yes" || typeof stamp !== "string") {
      return fail(400, {
        copyError: "Confirm removal of your private copies.",
      });
    }
    const count = await clearLibraryCopies(stamp);
    if (!count) {
      return fail(409, {
        copyError: "Your copies changed. Reload and review them again.",
      });
    }
    securityEvent("copies_cleared", { count });
    return {
      copyMessage:
        "Private copies cleared. Your bookmarks and passages are still in your library.",
    };
  },
  deleteArticles: async ({ locals, request, url }) => {
    requireCleanup(locals.account, request, url);
    const form = await request.formData();
    const stamp = form.get("stamp");
    if (
      form.get("confirmation") !== "DELETE ARTICLES" ||
      typeof stamp !== "string"
    )
      return fail(400, { libraryError: "Type DELETE ARTICLES to confirm." });
    const count = await deleteSavedArticles(stamp);
    if (!count) {
      return fail(409, {
        libraryError: "Your library changed. Reload and review it again.",
      });
    }
    securityEvent("library_deleted", { count });
    return { libraryMessage: "All saved articles permanently deleted." };
  },
  automaticCopies: async ({ locals, request, url }) => {
    if (!locals.account || request.headers.get("origin") !== url.origin) {
      error(403, "Sign in first.");
    }
    const value = (await request.formData()).get("enabled");
    if (value !== "on" && value !== "off") {
      return fail(400, { copyError: "Choose whether to save private copies." });
    }
    await setAutomaticCopies(value === "on");
    return {
      copyMessage:
        value === "on"
          ? "Automatic copies enabled."
          : "Automatic copies turned off.",
    };
  },
  developmentRole: async ({ cookies, locals, request, url }) => {
    if (!dev || !locals.developmentRole) error(404, "Page not found.");
    if (request.headers.get("origin") !== url.origin) {
      error(403, "Invalid origin.");
    }
    const role = (await request.formData()).get("role");
    if (role !== "admin" && role !== "member") error(400, "Invalid role.");
    const options = accountCookieOptions(dev, url);
    if (role === "member") cookies.set(developmentRoleCookie, role, options);
    else cookies.delete(developmentRoleCookie, options);
    redirect(303, "/account");
  },

  disconnect: async ({ locals, request, url }) => {
    if (
      !locals.account?.sessionId ||
      request.headers.get("origin") !== url.origin
    )
      error(403, "Sign in first.");
    const target = bookmarkId.safeParse(
      (await request.formData()).get("connection"),
    );
    if (!target.success) error(400, "Invalid connection.");
    await revokeConnection(locals.account.id, target.data);
    redirect(303, "/account");
  },
  revokeSession: async ({ locals, request }) => {
    const account = locals.account;
    if (!account?.sessionId) error(404, "Page not found.");
    const target = (await request.formData()).get("session");
    const id = bookmarkId.safeParse(target);
    if (target !== "other" && !id.success) {
      return fail(400, { sessionError: "Invalid session." });
    }
    const count = await revokeOtherSessions(account, id.data);
    if (count) {
      securityEvent("sessions_revoked", { count });
    }
    return {
      sessionMessage: count
        ? `Signed out ${count} other ${count === 1 ? "session" : "sessions"}.`
        : "No matching active sessions.",
    };
  },
  removePasskey: async ({ locals, request, cookies, url }) => {
    const account = locals.account;
    if (!account?.sessionId) error(404, "Page not found.");
    if (!account.recent) redirect(303, "/login?next=%2Faccount");
    const form = await request.formData();
    const key = bookmarkId.safeParse(form.get("key"));
    if (!key.success || form.get("confirm") !== "yes") {
      return fail(400, { passkeyError: "Confirm which passkey to remove." });
    }
    if (!(await removePasskey(account, key.data))) {
      return fail(409, {
        passkeyError:
          "Unable to remove this passkey. Keep at least one passkey and sign in again if needed.",
      });
    }
    securityEvent("passkey_removed");
    const options = accountCookieOptions(dev, url);
    cookies.delete(sessionCookie(options.secure), options);
    cookies.delete(ceremonyCookie(options.secure), options);
    redirect(303, "/login?next=%2Faccount");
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
    if (!(await deleteMemberAccount(account.id))) {
      return fail(409, { error: "This account is no longer available." });
    }
    securityEvent("account_deleted");
    const options = accountCookieOptions(dev, url);
    cookies.delete(sessionCookie(options.secure), options);
    cookies.delete(ceremonyCookie(options.secure), options);
    redirect(303, "/login");
  },
};
