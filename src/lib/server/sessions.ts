import type { Account } from "./accounts.ts";
import { database } from "./db.ts";

const browsers = [
  [/\b(?:Edg|EdgiOS|EdgA)\//, "Edge"],
  [/\b(?:OPR|Opera|OPiOS)\//, "Opera"],
  [/\bSamsungBrowser\//, "Samsung Internet"],
  [/\b(?:Firefox|FxiOS)\//, "Firefox"],
  [/\b(?:Chrome|CriOS|Chromium)\//, "Chrome"],
  [/\bSafari\//, "Safari"],
] as const;

const platforms = [
  [/\biPad\b/, "iPad"],
  [/\biPhone\b/, "iPhone"],
  [/\bAndroid\b/, "Android"],
  [/\bWindows\b/, "Windows"],
  [/\bMacintosh\b/, "Mac"],
  [/\bCrOS\b/, "ChromeOS"],
  [/\bLinux\b/, "Linux"],
] as const;

export function sessionBrowserLabel(userAgent: string) {
  const browser = browsers.find(([pattern]) => pattern.test(userAgent))?.[1];
  const platform = platforms.find(([pattern]) => pattern.test(userAgent))?.[1];
  return browser && platform
    ? `${browser} on ${platform}`
    : (browser ?? platform);
}

export async function activeSessions(account: Account) {
  if (!account.sessionId) return [];
  const { rows } = await database().query<{
    id: string;
    current: boolean;
    browser_label: string | null;
    authenticated_at: Date;
    expires_at: Date;
  }>(
    `SELECT id, id = $2 AS "current", browser_label, authenticated_at, expires_at
     FROM app_sessions WHERE user_id = $1 AND expires_at > now()
     ORDER BY "current" DESC, authenticated_at DESC, id`,
    [account.id, account.sessionId],
  );
  return rows;
}

export async function revokeOtherSessions(account: Account, target?: string) {
  if (!account.sessionId) return 0;
  const { rowCount } = await database().query(
    `DELETE FROM app_sessions WHERE user_id = $1 AND id <> $2
       AND ($3::uuid IS NULL OR id = $3) AND expires_at > now()`,
    [account.id, account.sessionId, target ?? null],
  );
  return rowCount ?? 0;
}

export async function revokeAccountSessions(admin: Account, userId?: string) {
  if (admin.role !== "admin" || !admin.sessionId || !admin.recent) return;
  const { rows } = await database().query<{
    count: number;
    signedOut: boolean;
  }>(
    `WITH revoked AS (
       DELETE FROM app_sessions WHERE ($1::uuid IS NULL OR user_id = $1)
         AND expires_at > now() RETURNING id
     )
     SELECT count(*)::int AS count, coalesce(bool_or(id = $2), false) AS "signedOut"
     FROM revoked`,
    [userId ?? null, admin.sessionId],
  );
  return rows[0];
}
