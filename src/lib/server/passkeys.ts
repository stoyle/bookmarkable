import {
  type AuthenticationResponseJSON,
  generateAuthenticationOptions,
  generateRegistrationOptions,
  type RegistrationResponseJSON,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import { Buffer } from "node:buffer";
import { randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import {
  type Account,
  secretToken,
  sessionSeconds,
  tokenHash,
} from "./accounts.ts";
import { sessionBrowserLabel } from "./sessions.ts";
import { database } from "./db.ts";

export type CeremonyKind = "invite" | "add" | "login";
interface Challenge {
  challenge: string;
  kind: CeremonyKind;
  invite_hash: string | null;
  user_id: string | null;
  display_name: string | null;
}

export async function allowAuthAttempt(address: string) {
  const { rowCount } = await database().query(
    `INSERT INTO app_auth_limits (key, requests, resets_at)
     VALUES ($1, 1, now() + interval '1 minute')
     ON CONFLICT (key) DO UPDATE SET
       requests = CASE WHEN app_auth_limits.resets_at <= now() THEN 1 ELSE app_auth_limits.requests + 1 END,
       resets_at = CASE WHEN app_auth_limits.resets_at <= now() THEN excluded.resets_at ELSE app_auth_limits.resets_at END
     WHERE app_auth_limits.resets_at <= now() OR app_auth_limits.requests < 30`,
    [tokenHash(address)],
  );
  return rowCount === 1;
}

export async function availableInvitation(inviteHash: string) {
  const { rows } = await database().query<{ setup_user_id: string | null }>(
    `SELECT i.setup_user_id FROM app_invites AS i WHERE i.token_hash = $1
       AND i.used_at IS NULL AND i.revoked_at IS NULL AND i.expires_at > now()
       AND (i.setup_user_id IS NULL OR EXISTS (
         SELECT FROM app_users AS u WHERE u.id = i.setup_user_id AND u.disabled_at IS NULL
           AND NOT EXISTS (SELECT FROM app_passkeys WHERE user_id = u.id)
       ))`,
    [inviteHash],
  );
  return rows[0];
}

export async function beginCeremony(
  kind: CeremonyKind,
  origin: string,
  account?: Account,
  invitation?: { token: string; name: string },
) {
  const rpID = new URL(origin).hostname;
  const db = database();
  let userId: string | undefined;
  let name: string | undefined;
  let inviteHash: string | undefined;
  let excludeCredentials: { id: string }[] = [];

  if (kind === "invite") {
    if (!invitation || account) return;
    inviteHash = tokenHash(invitation.token);
    const available = await availableInvitation(inviteHash);
    if (!available) return;
    userId = available.setup_user_id ?? randomUUID();
    name = invitation.name;
  } else if (kind === "add") {
    if (!account?.recent || !account.sessionId || account.development) return;
    userId = account.id;
    name = account.name;
    const { rows } = await db.query<{ id: string }>(
      "SELECT id FROM app_passkeys WHERE user_id = $1",
      [userId],
    );
    excludeCredentials = rows;
  }

  let options:
    | Awaited<ReturnType<typeof generateAuthenticationOptions>>
    | Awaited<ReturnType<typeof generateRegistrationOptions>>;
  if (kind === "login") {
    options = await generateAuthenticationOptions({
      rpID,
      userVerification: "required",
    });
  } else {
    if (userId === undefined || name === undefined) return;
    options = await generateRegistrationOptions({
      rpID,
      rpName: "Bookmarkable",
      userID: new TextEncoder().encode(userId),
      userName: name,
      attestationType: "none",
      excludeCredentials,
      authenticatorSelection: {
        residentKey: "required",
        userVerification: "required",
      },
    });
  }
  const cookie = secretToken();
  await db.query(
    `INSERT INTO app_auth_challenges (token_hash, challenge, kind, invite_hash, user_id, display_name, expires_at)
     VALUES ($1, $2, $3, $4, $5, $6, now() + interval '5 minutes')`,
    [tokenHash(cookie), options.challenge, kind, inviteHash, userId, name],
  );
  return { options, cookie };
}

async function saveSession(
  client: PoolClient,
  userId: string,
  userAgent: string,
) {
  const token = secretToken();
  const { rows } = await client.query<{ onboarding_pending: boolean }>(
    `INSERT INTO app_sessions (token_hash, user_id, expires_at, browser_label)
     VALUES ($1, $2, now() + make_interval(secs => $3), $4)
     RETURNING (SELECT onboarding_pending FROM app_users WHERE id = $2) AS onboarding_pending`,
    [
      tokenHash(token),
      userId,
      sessionSeconds,
      sessionBrowserLabel(userAgent) ?? null,
    ],
  );
  return { token, onboardingPending: rows[0].onboarding_pending, userId };
}

export async function finishCeremony(
  cookie: string,
  origin: string,
  response: RegistrationResponseJSON | AuthenticationResponseJSON,
  account?: Account,
  userAgent = "",
) {
  const db = database();
  const { rows } = await db.query<Challenge>(
    `DELETE FROM app_auth_challenges WHERE token_hash = $1 AND expires_at > now()
     RETURNING challenge, kind, invite_hash, user_id, display_name`,
    [tokenHash(cookie)],
  );
  const ceremony = rows[0];
  if (!ceremony) return;
  const expected = {
    expectedChallenge: ceremony.challenge,
    expectedOrigin: origin,
    expectedRPID: new URL(origin).hostname,
    requireUserVerification: true,
  };
  const client = await db.connect();
  let discard = false;
  let committed = false;
  try {
    await client.query("BEGIN");
    let result: {
      token: string | undefined;
      userId: string;
      onboardingPending: boolean;
    };
    if (ceremony.kind === "login") {
      const active = await client.query<{ id: string }>(
        `SELECT u.id FROM app_users AS u JOIN app_passkeys AS p ON p.user_id = u.id
         WHERE p.id = $1 AND u.disabled_at IS NULL FOR UPDATE OF u`,
        [response.id],
      );
      if (!active.rowCount) return;
      const { rows } = await client.query<{
        id: string;
        user_id: string;
        public_key: Uint8Array;
        sign_count: string;
      }>(
        `SELECT id, user_id, public_key, sign_count
         FROM app_passkeys WHERE id = $1 AND user_id = $2`,
        [response.id, active.rows[0].id],
      );
      const key = rows[0];
      const signed = response as AuthenticationResponseJSON;
      if (
        !key ||
        signed.response?.userHandle !==
          Buffer.from(key.user_id).toString("base64url")
      )
        return;
      const verified = await verifyAuthenticationResponse({
        ...expected,
        response: signed,
        credential: {
          id: key.id,
          publicKey: new Uint8Array(key.public_key),
          counter: Number(key.sign_count),
        },
      }).catch(() => null);
      if (!verified?.verified) return;
      await client.query(
        "UPDATE app_passkeys SET sign_count = $1, last_used_at = now() WHERE id = $2",
        [verified.authenticationInfo.newCounter, key.id],
      );
      result = await saveSession(client, key.user_id, userAgent);
    } else {
      if (!ceremony.user_id || !ceremony.display_name) return;
      const verified = await verifyRegistrationResponse({
        ...expected,
        response: response as RegistrationResponseJSON,
      }).catch(() => null);
      if (!verified?.verified) return;
      if (ceremony.kind === "invite") {
        const invite = await client.query<{ setup_user_id: string | null }>(
          `UPDATE app_invites SET used_at = now() WHERE token_hash = $1
           AND used_at IS NULL AND revoked_at IS NULL AND expires_at > now() RETURNING setup_user_id`,
          [ceremony.invite_hash],
        );
        if (!invite.rows[0]) return;
        if (invite.rows[0].setup_user_id) {
          if (invite.rows[0].setup_user_id !== ceremony.user_id) return;
          const owner = await client.query(
            "SELECT id FROM app_users WHERE id = $1 AND disabled_at IS NULL FOR UPDATE",
            [ceremony.user_id],
          );
          if (!owner.rowCount) return;
          const enrolled = await client.query(
            "SELECT 1 FROM app_passkeys WHERE user_id = $1 LIMIT 1",
            [ceremony.user_id],
          );
          if (enrolled.rowCount) return;
          await client.query(
            "UPDATE app_users SET name = $1, onboarding_pending = true WHERE id = $2",
            [ceremony.display_name, ceremony.user_id],
          );
        } else {
          await client.query(
            "INSERT INTO app_users (id, name) VALUES ($1, $2)",
            [ceremony.user_id, ceremony.display_name],
          );
        }
      } else {
        if (
          !account?.recent ||
          !account.sessionId ||
          account.development ||
          account.id !== ceremony.user_id
        )
          return;
        const active = await client.query(
          "SELECT id FROM app_users WHERE id = $1 AND disabled_at IS NULL FOR UPDATE",
          [account.id],
        );
        if (!active.rowCount) return;
        const session = await client.query(
          `SELECT id FROM app_sessions WHERE id = $1 AND user_id = $2
           AND expires_at > now() AND authenticated_at > now() - interval '5 minutes'
           FOR UPDATE`,
          [account.sessionId, account.id],
        );
        if (!session.rowCount) return;
      }
      const key = verified.registrationInfo.credential;
      await client.query(
        `INSERT INTO app_passkeys (id, user_id, public_key, sign_count, browser_label)
         VALUES ($1, $2, $3, $4, $5)`,
        [
          key.id,
          ceremony.user_id,
          Buffer.from(key.publicKey),
          key.counter,
          sessionBrowserLabel(userAgent) ?? null,
        ],
      );
      result =
        ceremony.kind === "invite"
          ? await saveSession(client, ceremony.user_id, userAgent)
          : {
              token: undefined,
              onboardingPending: false,
              userId: ceremony.user_id,
            };
    }
    await client.query("COMMIT");
    committed = true;
    return { ...result, kind: ceremony.kind };
  } finally {
    try {
      if (!committed) await client.query("ROLLBACK");
    } catch {
      discard = true;
    }
    client.release(discard);
  }
}
