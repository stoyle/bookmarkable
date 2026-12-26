import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import {
  createHash,
  createSign,
  generateKeyPairSync,
  randomBytes,
} from "node:crypto";
import type { RegistrationResponseJSON } from "@simplewebauthn/server";
import {
  accountFromSession,
  dismissOnboarding,
  registerSetupInvite,
  secretToken,
  tokenHash,
} from "../src/lib/server/accounts.ts";
import { subscribeToBookmarks } from "../src/lib/server/bookmark-events.ts";
import {
  findBookmark,
  findThumbnailUrl,
  saveBookmark,
  setRead,
} from "../src/lib/server/bookmarks.ts";
import {
  importCaptureStatus,
  setImportCapturePaused,
} from "../src/lib/server/capture-queue.ts";
import { database, sessionDatabase } from "../src/lib/server/db.ts";
import {
  libraryQuery,
  ownerId,
  withLibrary,
} from "../src/lib/server/library-db.ts";
import { libraryExport } from "../src/lib/server/library-export.ts";
import {
  allowAuthAttempt,
  availableInvitation,
  beginCeremony,
  finishCeremony,
} from "../src/lib/server/passkeys.ts";
import {
  listPasskeys,
  removePasskey,
} from "../src/lib/server/passkey-management.ts";
import {
  activeSessions,
  revokeAccountSessions,
  revokeOtherSessions,
} from "../src/lib/server/sessions.ts";

const origin = "https://bookmarks.example.org";
const rpIdHash = createHash("sha256").update(new URL(origin).hostname).digest();

function clientData(type: string, challenge: string, from = origin) {
  return Buffer.from(
    JSON.stringify({ type, challenge, origin: from, crossOrigin: false }),
  );
}

// An ES256 fixture authenticator. Production parses and validates the same
// WebAuthn responses through the real library.
function authenticator() {
  const id = randomBytes(16);
  const { privateKey, publicKey } = generateKeyPairSync("ec", {
    namedCurve: "prime256v1",
  });
  const { x, y } = publicKey.export({ format: "jwk" });
  const cose = Buffer.concat([
    Buffer.from("a5010203262001215820", "hex"),
    Buffer.from(x!, "base64url"),
    Buffer.from("225820", "hex"),
    Buffer.from(y!, "base64url"),
  ]);
  return {
    registration(challenge: string, from = origin): RegistrationResponseJSON {
      const authData = Buffer.concat([
        rpIdHash,
        Buffer.from([0x45, 0, 0, 0, 0]),
        Buffer.alloc(16),
        Buffer.from([0, id.length]),
        id,
        cose,
      ]);
      const attestation = Buffer.concat([
        Buffer.from(
          "a363666d74646e6f6e656761747453746d74a068617574684461746158",
          "hex",
        ),
        Buffer.from([authData.length]),
        authData,
      ]);
      return {
        id: id.toString("base64url"),
        rawId: id.toString("base64url"),
        type: "public-key",
        clientExtensionResults: {},
        response: {
          attestationObject: attestation.toString("base64url"),
          clientDataJSON: clientData(
            "webauthn.create",
            challenge,
            from,
          ).toString("base64url"),
        },
      };
    },
    assertion(challenge: string, userId: string, from = origin) {
      const authData = Buffer.concat([
        rpIdHash,
        Buffer.from([0x05, 0, 0, 0, 1]),
      ]);
      const data = clientData("webauthn.get", challenge, from);
      const signature = createSign("SHA256")
        .update(authData)
        .update(createHash("sha256").update(data).digest())
        .sign(privateKey);
      return {
        id: id.toString("base64url"),
        rawId: id.toString("base64url"),
        type: "public-key" as const,
        clientExtensionResults: {},
        response: {
          authenticatorData: authData.toString("base64url"),
          clientDataJSON: data.toString("base64url"),
          signature: signature.toString("base64url"),
          userHandle: Buffer.from(userId).toString("base64url"),
        },
      };
    },
  };
}

const db = database();

async function fixtureSession(userId: string, lifetime = "30 days") {
  const token = secretToken();
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO app_sessions (token_hash, user_id, expires_at)
     VALUES ($1, $2, now() + $3::interval) RETURNING id`,
    [tokenHash(token), userId, lifetime],
  );
  return { token, id: rows[0].id };
}

try {
  const address = "192.0.2.31";
  const attempts = await Promise.all(
    Array.from({ length: 32 }, () => allowAuthAttempt(address)),
  );
  assert.equal(attempts.filter(Boolean).length, 30);
  const limitKey = tokenHash(address);
  const {
    rows: [limit],
  } = await db.query<{ requests: number }>(
    "SELECT requests FROM app_auth_limits WHERE key = $1",
    [limitKey],
  );
  assert.equal(limit.requests, 30);
  await db.query(
    "UPDATE app_auth_limits SET resets_at = now() WHERE key = $1",
    [limitKey],
  );
  assert.equal(await allowAuthAttempt(address), true);

  const setup = secretToken();
  process.env.BOOKMARKABLE_SETUP_TOKEN = setup;
  await registerSetupInvite();
  const setupHash = tokenHash(setup);
  assert.equal((await availableInvitation(setupHash))?.setup_user_id, ownerId);
  const staleSetup = (await beginCeremony("invite", origin, undefined, {
    token: setup,
    name: "Second owner enrollment",
  }))!;
  const setupOptions = (await beginCeremony("invite", origin, undefined, {
    token: setup,
    name: "Original owner",
  }))!;
  const ownerKey = authenticator();
  assert.equal(
    await finishCeremony(
      setupOptions.cookie,
      origin,
      ownerKey.registration(
        setupOptions.options.challenge,
        "https://incorrect.example.org",
      ),
    ),
    undefined,
  );
  assert.equal(
    await finishCeremony(
      setupOptions.cookie,
      origin,
      ownerKey.registration(setupOptions.options.challenge),
    ),
    undefined,
  );
  const retry = (await beginCeremony("invite", origin, undefined, {
    token: setup,
    name: "Original owner",
  }))!;
  const ownerSession = (await finishCeremony(
    retry.cookie,
    origin,
    ownerKey.registration(retry.options.challenge),
  ))!;
  const owner = (await accountFromSession(ownerSession.token))!;
  assert.equal(owner.id, ownerId);
  assert.equal(owner.role, "admin");
  assert.equal(ownerSession.onboardingPending, true);
  assert.equal(owner.onboardingPending, true);
  assert.equal(await availableInvitation(setupHash), undefined);
  assert.equal(
    await beginCeremony("invite", origin, undefined, {
      token: setup,
      name: "Replay",
    }),
    undefined,
  );
  await registerSetupInvite();
  assert.equal(await availableInvitation(setupHash), undefined);

  // An enrolled owner stays protected even if the setup row loses its used marker.
  const {
    rows: [{ used_at: consumedAt }],
  } = await db.query<{ used_at: Date }>(
    "SELECT used_at FROM app_invites WHERE token_hash = $1",
    [setupHash],
  );
  assert.ok(consumedAt);
  await db.query(
    "UPDATE app_invites SET used_at = NULL WHERE token_hash = $1",
    [setupHash],
  );
  assert.equal(await availableInvitation(setupHash), undefined);
  assert.equal(
    await finishCeremony(
      staleSetup.cookie,
      origin,
      authenticator().registration(staleSetup.options.challenge),
    ),
    undefined,
  );
  await db.query("UPDATE app_invites SET used_at = $2 WHERE token_hash = $1", [
    setupHash,
    consumedAt,
  ]);

  const backup = (await beginCeremony("add", origin, owner))!;
  const backupKey = authenticator();
  assert.ok(
    await finishCeremony(
      backup.cookie,
      origin,
      backupKey.registration(backup.options.challenge),
      owner,
    ),
  );
  assert.equal(
    (
      await db.query("SELECT id FROM app_passkeys WHERE user_id = $1", [
        ownerId,
      ])
    ).rowCount,
    2,
  );

  const invitation = { token: secretToken(), name: "Invited reader" };
  await db.query(
    "INSERT INTO app_invites (token_hash, label, expires_at) VALUES ($1, 'Member', now() + interval '7 days')",
    [tokenHash(invitation.token)],
  );
  assert.equal(
    (await availableInvitation(tokenHash(invitation.token)))?.setup_user_id,
    null,
  );
  const options = (await beginCeremony(
    "invite",
    origin,
    undefined,
    invitation,
  ))!;
  const racing = (await beginCeremony(
    "invite",
    origin,
    undefined,
    invitation,
  ))!;
  const memberKey = authenticator();
  // The same invite cannot create two accounts, even with two valid passkeys.
  const [registered, replayed] = await Promise.all([
    finishCeremony(
      options.cookie,
      origin,
      memberKey.registration(options.options.challenge),
    ),
    finishCeremony(
      racing.cookie,
      origin,
      authenticator().registration(racing.options.challenge),
    ),
  ]);
  assert.equal(Number(Boolean(registered)) + Number(Boolean(replayed)), 1);
  assert.equal(
    await availableInvitation(tokenHash(invitation.token)),
    undefined,
  );
  const member = (await accountFromSession((registered ?? replayed)?.token))!;
  assert.equal(member.role, "member");
  assert.equal(member.onboardingPending, true);
  await dismissOnboarding(member.id);
  await dismissOnboarding(member.id);
  assert.equal(
    (await accountFromSession((registered ?? replayed)?.token))
      ?.onboardingPending,
    false,
  );
  const login = (await beginCeremony("login", origin))!;
  const signedIn = (await finishCeremony(
    login.cookie,
    origin,
    ownerKey.assertion(login.options.challenge, ownerId),
    undefined,
    "Mozilla/5.0 (Windows NT 10.0) Chrome/145.0 Safari/537.36 Edg/145.0",
  ))!;
  const signedInOwner = (await accountFromSession(signedIn.token))!;
  assert.equal(signedInOwner.id, ownerId);
  const expired = await fixtureSession(ownerId, "-1 second");
  assert.equal(await accountFromSession(expired.token), undefined);
  const ownerSessions = await activeSessions(signedInOwner);
  assert.equal(ownerSessions.length, 2);
  const [current] = ownerSessions;
  assert.equal(current.current, true);
  assert.equal(current.browser_label, "Edge on Windows");
  assert.equal(
    current.expires_at.getTime() - current.authenticated_at.getTime(),
    365 * 86_400_000,
  );
  assert.equal(await revokeOtherSessions(signedInOwner, current.id), 0);
  assert.equal(await revokeOtherSessions(signedInOwner, member.sessionId), 0);
  assert.equal(await revokeOtherSessions(signedInOwner, owner.sessionId), 1);
  assert.equal(await revokeOtherSessions(signedInOwner, owner.sessionId), 0);
  assert.equal(await accountFromSession(ownerSession.token), undefined);
  const otherOwner = await fixtureSession(ownerId);
  assert.equal(await revokeOtherSessions(signedInOwner), 1);
  assert.equal(await accountFromSession(otherOwner.token), undefined);
  assert.equal(await revokeAccountSessions(member), undefined);
  assert.equal(
    await revokeAccountSessions({ ...signedInOwner, recent: false }),
    undefined,
  );
  assert.equal((await activeSessions(member)).length, 1);

  const url = "https://isolation.example.com/same-url";
  const one = await withLibrary(ownerId, () =>
    saveBookmark({ url, title: "Owner private title" }),
  );
  const two = await withLibrary(member.id, () =>
    saveBookmark({ url, title: "Member private title" }),
  );
  assert.notEqual(one.id, two.id);
  await withLibrary(member.id, async () => {
    const existing = await saveBookmark({
      url,
      title: "Replacement",
      tags: ["other"],
      readLater: false,
    });
    assert.equal(existing.id, two.id);
    assert.equal(existing.created, false);
    const original = await findBookmark(two.id);
    assert.equal(original.title, "Member private title");
    assert.deepEqual(original.tags, []);
    assert.equal(original.read_at, null);
    assert.equal(await findBookmark(one.id), undefined);
    assert.equal(await findThumbnailUrl(one.id), null);
    assert.equal(await setRead(one.id, true), false);
    assert.equal(
      (
        await libraryQuery("SELECT * FROM jobs WHERE bookmark_id = $1", [
          one.id,
        ])
      ).rowCount,
      0,
    );
    assert.equal((await importCaptureStatus()).paused, false);
    await setImportCapturePaused(true);
    let exported = "";
    for await (const chunk of libraryExport()) exported += chunk;
    assert.deepEqual(
      JSON.parse(exported).bookmarks.map(({ id }: { id: string }) => id),
      [two.id],
    );
  });
  await withLibrary(ownerId, async () => {
    assert.equal(await findBookmark(two.id), undefined);
    await setImportCapturePaused(false);
  });
  assert.equal(
    (await withLibrary(member.id, importCaptureStatus)).paused,
    true,
  );
  const notifications: string[] = [];
  let signal = () => {};
  let ownerRevision = "";
  let ownerStop = subscribeToBookmarks(ownerId, (revision) => {
    ownerRevision = revision;
    notifications.push("owner");
    signal();
  });
  const memberStop = subscribeToBookmarks(member.id, () => {
    notifications.push("member");
    signal();
  });
  const received = async (count: number) => {
    if (notifications.length >= count) return;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error("No library event arrived.")),
        4000,
      );
      signal = () => {
        if (notifications.length < count) return;
        clearTimeout(timer);
        resolve();
      };
    });
  };
  let stopOtherTab: (() => void) | undefined;
  try {
    await received(2);
    const secondTab: string[] = [];
    stopOtherTab = subscribeToBookmarks(ownerId, (revision) =>
      secondTab.push(revision),
    );
    assert.deepEqual(secondTab, [ownerRevision]);
    notifications.length = 0;
    assert.equal(await withLibrary(ownerId, () => setRead(one.id, true)), true);
    await received(1);
    assert.equal(secondTab.length, 2);
    assert.equal(secondTab[1], ownerRevision);
    stopOtherTab();
    assert.equal(
      await withLibrary(member.id, () => setRead(two.id, true)),
      true,
    );
    await received(2);
    assert.deepEqual(notifications, ["owner", "member"]);
    const revisionBeforeReconnect = ownerRevision;
    ownerStop();
    ownerStop = subscribeToBookmarks(ownerId, (revision) => {
      ownerRevision = revision;
      notifications.push("owner");
      signal();
    });
    assert.equal(ownerRevision, revisionBeforeReconnect);
    await withLibrary(ownerId, () => setRead(one.id, false));
    await received(4);
    assert.equal(secondTab.length, 2);
    assert.notEqual(ownerRevision, revisionBeforeReconnect);
  } finally {
    ownerStop();
    stopOtherTab?.();
    memberStop();
  }
  await db.query("UPDATE app_users SET disabled_at = now() WHERE id = $1", [
    member.id,
  ]);
  assert.equal(
    await accountFromSession((registered ?? replayed)?.token),
    undefined,
  );
  await db.query("UPDATE app_users SET disabled_at = NULL WHERE id = $1", [
    member.id,
  ]);
  const otherMember = await fixtureSession(member.id);
  assert.deepEqual(await revokeAccountSessions(signedInOwner, member.id), {
    count: 2,
    signedOut: false,
  });
  assert.equal(await accountFromSession(otherMember.token), undefined);
  assert.equal(
    await accountFromSession((registered ?? replayed)?.token),
    undefined,
  );
  assert.ok(await accountFromSession(signedIn.token));
  const futureMember = await fixtureSession(member.id);
  assert.deepEqual(await revokeAccountSessions(signedInOwner), {
    count: 2,
    signedOut: true,
  });
  assert.equal(await accountFromSession(signedIn.token), undefined);
  assert.equal(await accountFromSession(futureMember.token), undefined);

  const backupLogin = (await beginCeremony("login", origin))!;
  const backupSession = (await finishCeremony(
    backupLogin.cookie,
    origin,
    backupKey.assertion(backupLogin.options.challenge, ownerId),
  ))!;
  const reauthenticated = (await accountFromSession(backupSession.token))!;
  const keys = await listPasskeys(ownerId);
  const ownerKeyId = ownerKey.registration("unused").id;
  const removed = (
    await db.query<{ management_id: string }>(
      "SELECT management_id FROM app_passkeys WHERE id = $1",
      [ownerKeyId],
    )
  ).rows[0].management_id;
  const kept = keys.find(({ management_id }) => management_id !== removed)!;
  assert.ok(kept.last_used_at);
  assert.equal(
    await removePasskey({ ...reauthenticated, recent: false }, removed),
    false,
  );
  const unrelated = (await listPasskeys(member.id))[0];
  assert.equal(
    await removePasskey(reauthenticated, unrelated.management_id),
    false,
  );
  assert.equal(await removePasskey(reauthenticated, removed), true);
  assert.equal(await accountFromSession(backupSession.token), undefined);
  assert.deepEqual(
    (await listPasskeys(ownerId)).map((key) => key.management_id),
    [kept.management_id],
  );
  const freshOwner = await fixtureSession(ownerId);
  const freshAccount = (await accountFromSession(freshOwner.token))!;
  assert.equal(await removePasskey(freshAccount, kept.management_id), false);
  const removedLogin = (await beginCeremony("login", origin))!;
  assert.equal(
    await finishCeremony(
      removedLogin.cookie,
      origin,
      ownerKey.assertion(removedLogin.options.challenge, ownerId),
    ),
    undefined,
  );
} finally {
  await Promise.all([db.end(), sessionDatabase().end()]);
}
