import { error, fail } from "@sveltejs/kit";
import { dev } from "$app/env";
import { z } from "zod";
import { bookmarkId } from "#lib/bookmark-input.ts";
import {
  type Account,
  passkeyOrigin,
  secretToken,
  tokenHash,
  tokenPattern,
} from "#lib/server/accounts.ts";
import { accountUsage } from "#lib/server/account-usage.ts";
import { updateDeletionSchedule } from "#lib/server/account-deletion.ts";
import { database } from "#lib/server/db.ts";
import type { Actions, PageServerLoad } from "./$types";

function requireAdmin(account?: Account) {
  if (account?.role !== "admin") error(404, "Page not found.");
  return account;
}

export const load: PageServerLoad = async ({ locals }) => {
  const admin = requireAdmin(locals.account);
  const db = database();
  const [invites, accounts, keys] = await Promise.all([
    db.query<
      {
        token_hash: string;
        label: string;
        expires_at: Date;
        used_at: Date | null;
        revoked_at: Date | null;
      }
    >(
      `SELECT token_hash, label, expires_at, used_at, revoked_at FROM app_invites
       WHERE setup_user_id IS NULL ORDER BY expires_at DESC LIMIT 100`,
    ),
    accountUsage(),
    db.query("SELECT id FROM app_passkeys WHERE user_id = $1", [admin.id]),
  ]);
  return {
    invitations: invites.rows,
    accounts,
    ready: admin.development || keys.rows.length >= 2,
    now: new Date(),
  };
};

export const actions: Actions = {
  invite: async ({ locals, request, url }) => {
    const admin = requireAdmin(locals.account);
    const form = await request.formData();
    const label = z.string().trim().min(1).max(80).refine((value) =>
      !value.includes("\0")
    ).safeParse(form.get("label"));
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
    return {
      link: new URL(`/login#invite=${token}`, passkeyOrigin(dev, url)).href,
    };
  },
  revoke: async ({ locals, request }) => {
    requireAdmin(locals.account);
    const key = z.string().regex(tokenPattern).safeParse(
      (await request.formData()).get("key"),
    );
    if (!key.success) return fail(400, { error: "Invalid invitation." });
    await database().query(
      `UPDATE app_invites SET revoked_at = now()
       WHERE token_hash = $1 AND setup_user_id IS NULL AND used_at IS NULL AND revoked_at IS NULL`,
      [key.data],
    );
    return { message: "Invitation revoked." };
  },
  access: async ({ locals, request }) => {
    requireAdmin(locals.account);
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
    return {
      message: access.data === "disable"
        ? "Account disabled."
        : "Account enabled.",
    };
  },
  deletionSchedule: async ({ locals, request }) => {
    requireAdmin(locals.account);
    const form = await request.formData();
    const id = bookmarkId.safeParse(form.get("id"));
    const operation = form.get("operation");
    const date = z.iso.date().refine((value) => !value.startsWith("0000-"))
      .safeParse(operation === "schedule" ? form.get("date") : null);
    if (!id.success || (operation !== "schedule" && operation !== "cancel")) {
      return fail(400, { error: "Invalid account action." });
    }
    if (operation === "schedule" && !date.success) {
      return fail(400, { error: "Choose a future deletion date." });
    }
    if (!await updateDeletionSchedule(id.data, date.data ?? null)) {
      return fail(409, {
        error:
          "The account must be suspended and the deletion date must be in the future.",
      });
    }
    return {
      message: operation === "schedule"
        ? "Account deletion scheduled."
        : "Scheduled deletion canceled.",
    };
  },
};
