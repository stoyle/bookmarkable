import assert from "node:assert/strict";
import {
  accountCookieOptions,
  ceremonyCookie,
  developmentUserForRequest,
  sessionCookie,
} from "../src/lib/server/accounts.ts";

Deno.test("the local-user shortcut stays out of real browser authentication", () => {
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

Deno.test("authentication cookies require Secure outside loopback development", () => {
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
