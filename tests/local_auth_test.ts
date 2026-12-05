import { test } from "node:test";
import assert from "node:assert/strict";
import {
  type Account,
  accountCookieOptions,
  ceremonyCookie,
  developmentRolePreview,
  developmentUserForRequest,
  sessionCookie,
} from "../src/lib/server/accounts.ts";
import { ownerId } from "../src/lib/server/library-db.ts";

test("the local-user shortcut stays out of real browser authentication", () => {
  const local = (path: string) => new URL(path, "http://localhost:5173");
  assert.equal(
    developmentUserForRequest(true, local("/admin"), "owner"),
    "owner",
  );
  assert.equal(
    developmentUserForRequest(true, local("/login"), "owner"),
    undefined,
  );
  assert.equal(
    developmentUserForRequest(true, local("/auth"), "owner"),
    undefined,
  );
  assert.equal(
    developmentUserForRequest(false, local("/"), "owner"),
    undefined,
  );
  assert.equal(developmentUserForRequest(true, local("/"), "off"), undefined);
  assert.equal(
    developmentUserForRequest(true, new URL("https://example.org"), "owner"),
    undefined,
  );
});

test("role preview only applies to the loopback development owner", () => {
  const local = new URL("http://localhost:5173/read/article");
  const owner: Account = {
    id: ownerId,
    name: "Owner",
    role: "admin",
    recent: true,
    onboardingPending: false,
    development: true,
  };
  const selection = developmentUserForRequest(true, local, "owner");
  assert.equal(developmentRolePreview(selection, owner, undefined), "admin");
  assert.equal(developmentRolePreview(selection, owner, "member"), "member");
  assert.equal(developmentRolePreview(selection, owner, "invalid"), "admin");
  assert.equal(owner.role, "admin");

  const production = developmentUserForRequest(false, local, "owner");
  const remote = developmentUserForRequest(
    true,
    new URL("https://example.org"),
    "owner",
  );
  for (const inactive of [production, remote, "demo"]) {
    assert.equal(developmentRolePreview(inactive, owner, "admin"), undefined);
  }
  for (
    const ineligible of [
      { ...owner, development: false },
      { ...owner, sessionId: "session" },
      { ...owner, id: "other-account" },
      { ...owner, role: "member" as const },
    ]
  ) {
    assert.equal(
      developmentRolePreview(selection, ineligible, "admin"),
      undefined,
    );
  }
});

test("authentication cookies require Secure outside loopback development", () => {
  const expected = { path: "/", httpOnly: true, secure: true, sameSite: "lax" };
  assert.deepEqual(
    accountCookieOptions(false, new URL("https://example.org")),
    expected,
  );
  assert.deepEqual(
    accountCookieOptions(false, new URL("http://localhost")),
    expected,
  );
  assert.deepEqual(
    accountCookieOptions(true, new URL("http://example.org")),
    expected,
  );
  assert.deepEqual(accountCookieOptions(true, new URL("http://localhost")), {
    ...expected,
    secure: false,
  });
  assert.equal(sessionCookie(expected.secure), "__Host-bookmarkable-session");
  assert.equal(ceremonyCookie(expected.secure), "__Host-bookmarkable-ceremony");
});
