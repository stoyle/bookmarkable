import { createHash, randomBytes } from "node:crypto";
import { env } from "node:process";
import { database, sessionDatabase } from "./db.ts";
import { ownerId } from "./library-db.ts";

export function sessionCookie(https: boolean) {
  return https ? "__Host-bookmarkable-session" : "bookmarkable-session";
}

export function ceremonyCookie(https: boolean) {
  return https ? "__Host-bookmarkable-ceremony" : "bookmarkable-ceremony";
}
export const sessionSeconds = 365 * 24 * 60 * 60;
export const ceremonySeconds = 5 * 60;
export const tokenPattern = /^[a-f0-9]{64}$/;
export const loopbackHosts = ["localhost", "127.0.0.1", "[::1]"];

export function accountCookieOptions(development: boolean, url: URL) {
  return {
    path: "/",
    httpOnly: true,
    secure: !(
      development &&
      url.protocol === "http:" &&
      loopbackHosts.includes(url.hostname)
    ),
    sameSite: "lax" as const,
  };
}

export interface Account {
  id: string;
  name: string;
  role: "member" | "admin";
  recent: boolean;
  onboardingPending: boolean;
  sessionId?: string;
  development?: boolean;
}

export function secretToken() {
  return randomBytes(32).toString("hex");
}

export function tokenHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function authOrigin(development: boolean, requestUrl?: URL) {
  const configured = env.ORIGIN;
  const url = configured
    ? new URL(configured)
    : development && requestUrl
      ? requestUrl
      : null;
  if (
    !url ||
    (configured && configured !== url.origin) ||
    (url.protocol !== "https:" &&
      !(
        development &&
        url.protocol === "http:" &&
        loopbackHosts.includes(url.hostname)
      ))
  )
    throw new Error("Set ORIGIN to Bookmarkable's canonical HTTPS origin.");
  return url.origin;
}

export function passkeyOrigin(development: boolean, requestUrl: URL) {
  const origin = new URL(authOrigin(development, requestUrl));
  if (development && loopbackHosts.includes(origin.hostname)) {
    origin.hostname = "localhost";
  }
  return origin.origin;
}

export function developmentUserForRequest(
  development: boolean,
  url: URL,
  selection: string | undefined,
) {
  // Auth routes must exercise the real session and passkey flow.
  return development &&
    selection &&
    selection !== "off" &&
    loopbackHosts.includes(url.hostname) &&
    url.pathname !== "/auth" &&
    url.pathname !== "/login"
    ? selection
    : undefined;
}

export const developmentRoleCookie = "bookmarkable-development-role";

export function developmentRolePreview(
  selection: string | undefined,
  account: Account | undefined,
  requested: string | undefined,
): Account["role"] | undefined {
  if (
    selection !== "owner" ||
    !account?.development ||
    account.sessionId ||
    account.id !== ownerId ||
    account.role !== "admin"
  )
    return undefined;
  return requested === "member" ? "member" : "admin";
}

export class SessionLookupBusy extends Error {}

const sessionLookups = new Map<string, Promise<Account | undefined>>();

export async function accountFromSession(token?: string) {
  if (!token || !tokenPattern.test(token)) return undefined;
  const hash = tokenHash(token);
  const pending = sessionLookups.get(hash);
  if (pending) return pending;
  if (sessionLookups.size >= 8) throw new SessionLookupBusy();
  const lookup = sessionDatabase()
    .query<Account>(
      `SELECT u.id, u.name, u.role, u.onboarding_pending AS "onboardingPending", s.id AS "sessionId",
       s.authenticated_at > now() - interval '5 minutes' AS recent
     FROM app_users AS u JOIN app_sessions AS s ON s.user_id = u.id
     WHERE s.token_hash = $1 AND s.expires_at > now() AND u.disabled_at IS NULL`,
      [hash],
    )
    .then(({ rows }) => rows[0]);
  sessionLookups.set(hash, lookup);
  try {
    return await lookup;
  } finally {
    sessionLookups.delete(hash);
  }
}

export async function developmentAccount(selection: string) {
  if (selection === "owner") {
    const { rows } = await database().query<Account>(
      'SELECT id, name, role, onboarding_pending AS "onboardingPending" FROM app_users WHERE id = $1',
      [ownerId],
    );
    return { ...rows[0], recent: true, development: true };
  }
  if (selection !== "demo") {
    throw new Error("Choose owner, demo, or off for BOOKMARKABLE_DEV_USER.");
  }
  const id = "00000000-0000-4000-8000-000000000002";
  await database().query(
    "INSERT INTO app_users (id, name) VALUES ($1, 'Demo reader') ON CONFLICT DO NOTHING",
    [id],
  );
  return {
    id,
    name: "Demo reader",
    role: "member",
    recent: true,
    development: true,
    onboardingPending: false,
  } satisfies Account;
}

export async function dismissOnboarding(accountId: string) {
  await database().query(
    "UPDATE app_users SET onboarding_pending = false WHERE id = $1 AND disabled_at IS NULL AND onboarding_pending",
    [accountId],
  );
}

export function registerSetupInvite() {
  const token = env.BOOKMARKABLE_SETUP_TOKEN;
  if (!token) return;
  if (!tokenPattern.test(token)) {
    throw new Error(
      "BOOKMARKABLE_SETUP_TOKEN must be 64 lowercase hexadecimal characters.",
    );
  }
  return database().query(
    `INSERT INTO app_invites (token_hash, label, setup_user_id, expires_at)
     SELECT $1, 'Owner setup', id, now() + interval '1 day'
     FROM app_users WHERE id = $2 AND NOT EXISTS (SELECT FROM app_passkeys WHERE user_id = $2)
     ON CONFLICT (setup_user_id) DO UPDATE SET token_hash = excluded.token_hash,
       expires_at = excluded.expires_at
       WHERE app_invites.used_at IS NULL AND app_invites.token_hash <> excluded.token_hash
         AND NOT EXISTS (SELECT FROM app_passkeys WHERE user_id = $2)`,
    [tokenHash(token), ownerId],
  );
}

export async function expireAuthData() {
  await database().query(
    `DELETE FROM app_auth_challenges WHERE expires_at <= now();
     DELETE FROM mcp_grants WHERE expires_at <= now();
     DELETE FROM app_sessions WHERE expires_at <= now();
     DELETE FROM app_auth_limits WHERE resets_at <= now()`,
  );
}
