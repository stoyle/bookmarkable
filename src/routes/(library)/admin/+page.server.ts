import {
  clearPublisherCopies,
  copyTarget,
  listCopyBlocks,
  previewPublisherCopies,
  removeCopyBlock,
} from "#lib/server/library-cleanup.ts";
import { error, fail, redirect } from "@sveltejs/kit";
import { dev } from "$app/env";
import { z } from "zod";
import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  type Account,
  accountCookieOptions,
  passkeyOrigin,
  secretToken,
  sessionCookie,
  tokenHash,
  tokenPattern,
} from "#lib/server/accounts.ts";
import { accountUsage } from "#lib/server/account-usage.ts";
import { updateDeletionSchedule } from "#lib/server/account-deletion.ts";
import { unreadContactCount } from "#lib/server/contact-messages.ts";
import { database } from "#lib/server/db.ts";
import { revokeAccountSessions } from "#lib/server/sessions.ts";
import { securityEvent } from "#lib/server/security-events.ts";
import type { Actions, PageServerLoad } from "./$types";

function requireAdmin(account?: Account) {
  if (account?.role !== "admin") error(404, "Page not found.");
  return account;
}

function requireRecentAdmin(account?: Account) {
  const admin = requireAdmin(account);
  if (!admin.recent) redirect(303, "/login?next=%2Fadmin");
  return admin;
}

export const load: PageServerLoad = async ({ locals }) => {
  const admin = requireAdmin(locals.account);
  const db = database();
  const [invites, accounts, keys, unreadContacts, copyBlocks] =
    await Promise.all([
      db.query<{
        token_hash: string;
        label: string;
        expires_at: Date;
        used_at: Date | null;
        revoked_at: Date | null;
      }>(
        `SELECT token_hash, label, expires_at, used_at, revoked_at FROM app_invites
       WHERE setup_user_id IS NULL ORDER BY expires_at DESC LIMIT 100`,
      ),
      accountUsage(),
      db.query("SELECT id FROM app_passkeys WHERE user_id = $1", [admin.id]),
      unreadContactCount(),
      listCopyBlocks(admin),
    ]);
  return {
    invitations: invites.rows,
    copyBlocks,
    unreadContacts,
    accounts,
    ready: admin.development || keys.rows.length >= 2,
    canRevokeSessions: Boolean(admin.sessionId),
    recent: admin.recent,
    now: new Date(),
  };
};

function copyAdmin(account: Account | undefined, request: Request, url: URL) {
  const admin = requireRecentAdmin(account);
  if (request.headers.get("origin") !== url.origin) {
    error(403, "Invalid origin.");
  }
  return admin;
}
export const actions: Actions = {
  previewCopies: async ({ locals, request, url }) => {
    const admin = copyAdmin(locals.account, request, url);
    const target = copyTarget.safeParse(
      (await request.formData()).get("target"),
    );
    if (!target.success) {
      return fail(400, {
        copyError: "Enter a domain or a full HTTP or HTTPS article URL.",
      });
    }
    const copyPreview = await previewPublisherCopies(admin, target.data);
    if (!copyPreview) error(403, "Admin access required.");
    return { copyPreview };
  },
  clearCopies: async ({ locals, request, url }) => {
    const admin = copyAdmin(locals.account, request, url);
    const form = await request.formData();
    const target = copyTarget.safeParse(form.get("target"));
    const stamp = form.get("stamp");
    const block = form.get("block") === "yes";
    if (
      !target.success ||
      typeof stamp !== "string" ||
      form.get("confirm") !== "yes" ||
      (!block && stamp === "0")
    )
      return fail(400, { copyError: "Review and confirm the cleanup first." });
    const count = await clearPublisherCopies(admin, target.data, stamp, block);
    if (count === null) {
      return fail(409, {
        copyError: "The selection changed. Review this address again.",
      });
    }
    if (count) securityEvent("publisher_copies_cleared", { count });
    if (block) securityEvent("copy_block_added");
    return {
      copyMessage: [
        count
          ? `Cleared copies for ${count} ${
              count === 1 ? "bookmark" : "bookmarks"
            }.`
          : "",
        block ? "Future copies blocked." : "",
      ]
        .join(" ")
        .trim(),
    };
  },
  unblockCopies: async ({ locals, request, url }) => {
    const admin = copyAdmin(locals.account, request, url);
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    if (!id.success || form.get("confirm") !== "yes") {
      return fail(400, { copyError: "Confirm which block to remove." });
    }
    if (!(await removeCopyBlock(admin, id.data))) {
      return fail(409, { copyError: "This block is no longer available." });
    }
    securityEvent("copy_block_removed");
    return {
      copyMessage: "Block removed. Other copy restrictions still apply.",
    };
  },
  revokeSessions: async ({ locals, request, cookies, url }) => {
    const admin = requireRecentAdmin(locals.account);
    if (!admin.sessionId) error(404, "Page not found.");
    const form = await request.formData();
    const target = form.get("account");
    const id = bookmarkId.safeParse(target);
    if (target === "all") {
      if (form.get("confirm") !== "yes") {
        return fail(400, {
          error: "Confirm that you want to sign out everyone.",
        });
      }
    } else if (!id.success) {
      return fail(400, { error: "Invalid account." });
    }
    const result = await revokeAccountSessions(admin, id.data);
    if (!result) error(404, "Page not found.");
    securityEvent("sessions_revoked", {
      count: result.count,
      alert: target === "all",
    });
    if (result.signedOut) {
      const options = accountCookieOptions(dev, url);
      cookies.delete(sessionCookie(options.secure), options);
      redirect(303, "/login?next=%2Fadmin");
    }
    return {
      message: result.count
        ? `Signed out ${result.count} ${
            result.count === 1 ? "session" : "sessions"
          }.`
        : "No active sessions.",
    };
  },
  invite: async ({ locals, request, url }) => {
    const admin = requireRecentAdmin(locals.account);
    const form = await request.formData();
    const label = z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine((value) => !value.includes("\0"))
      .safeParse(form.get("label"));
    if (!label.success) {
      return fail(400, { error: "Enter a label up to 80 characters." });
    }
    const token = secretToken();
    const result = await database().query(
      `INSERT INTO app_invites (token_hash, label, expires_at)
       SELECT $1, $2, now() + interval '7 days'
       WHERE $3 OR (SELECT count(*) FROM app_passkeys WHERE user_id = $4) >= 2`,
      [tokenHash(token), label.data, Boolean(admin.development), admin.id],
    );
    if (!result.rowCount) {
      return fail(409, {
        error: "Add a backup passkey before creating invitations.",
      });
    }
    securityEvent("invite_created");
    return {
      link: new URL(`/login#invite=${token}`, passkeyOrigin(dev, url)).href,
    };
  },
  revoke: async ({ locals, request }) => {
    requireRecentAdmin(locals.account);
    const key = z
      .string()
      .regex(tokenPattern)
      .safeParse((await request.formData()).get("key"));
    if (!key.success) return fail(400, { error: "Invalid invitation." });
    const result = await database().query(
      `UPDATE app_invites SET revoked_at = now()
       WHERE token_hash = $1 AND setup_user_id IS NULL AND used_at IS NULL AND revoked_at IS NULL`,
      [key.data],
    );
    if (result.rowCount) securityEvent("invite_revoked");
    return { message: "Invitation revoked." };
  },
  access: async ({ locals, request }) => {
    requireRecentAdmin(locals.account);
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const access = z.enum(["enable", "disable"]).safeParse(form.get("access"));
    if (!id.success || !access.success) {
      return fail(400, { error: "Invalid account action." });
    }
    const result = await database().query(
      `WITH updated AS (
         UPDATE app_users SET disabled_at = CASE WHEN $2 THEN coalesce(disabled_at, now()) ELSE NULL END,
           deletion_scheduled_at = CASE WHEN $2 THEN deletion_scheduled_at ELSE NULL END
         WHERE id = $1 AND role = 'member' RETURNING id
       ), ended_sessions AS (
         DELETE FROM app_sessions WHERE user_id IN (SELECT id FROM updated)
       )
       SELECT id FROM updated`,
      [id.data, access.data === "disable"],
    );
    if (!result.rowCount) {
      return fail(404, { error: "Member account unavailable." });
    }
    securityEvent(
      access.data === "disable" ? "account_suspended" : "account_restored",
    );
    return {
      message:
        access.data === "disable" ? "Account disabled." : "Account enabled.",
    };
  },
  deletionSchedule: async ({ locals, request }) => {
    requireRecentAdmin(locals.account);
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const operation = form.get("operation");
    const date = z.iso
      .date()
      .refine((value) => !value.startsWith("0000-"))
      .safeParse(operation === "schedule" ? form.get("date") : null);
    if (!id.success || (operation !== "schedule" && operation !== "cancel")) {
      return fail(400, { error: "Invalid account action." });
    }
    if (operation === "schedule" && !date.success) {
      return fail(400, { error: "Choose a future deletion date." });
    }
    if (!(await updateDeletionSchedule(id.data, date.data ?? null))) {
      return fail(409, {
        error:
          "The account must be suspended and the deletion date must be in the future.",
      });
    }
    securityEvent(
      operation === "schedule"
        ? "account_deletion_scheduled"
        : "account_deletion_canceled",
      { alert: operation === "schedule" },
    );
    return {
      message:
        operation === "schedule"
          ? "Account deletion scheduled."
          : "Scheduled deletion canceled.",
    };
  },
};
