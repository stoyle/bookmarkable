import { test } from "node:test";
import assert from "node:assert/strict";
import { errorDetails, logServerError } from "../src/lib/server/server-log.ts";

test("undefined-column errors expose only a database column identifier", () => {
  const details = (message: string) =>
    errorDetails(Object.assign(new Error(message), { code: "42703" }));
  assert.equal(
    details('column "added_via" does not exist').column,
    "added_via",
  );
  assert.equal(
    details('column "https://private.test" does not exist').column,
    undefined,
  );
});

test("server error logs keep actionable locations and omit exception data", () => {
  const error = Object.assign(
    new TypeError("https://example.test/?token=secret"),
    {
      code: "23505",
      stack: `TypeError: https://example.test/?token=secret
    at token-secret (file:///Users/local/bookmarkable/src/routes/(library)/feeds/+page.server.ts:18:4)
    at remote (https://example.test/private/secret.js:20:6)
    at run (node:internal/async_hooks:12:3)`,
    },
  );
  assert.deepEqual(errorDetails(error), {
    type: "TypeError",
    code: "23505",
    frames: [
      "src/routes/(library)/feeds/+page.server.ts:18:4",
      "node:internal/async_hooks:12:3",
    ],
  });
  const errorLog = console.error;
  const lines: string[] = [];
  try {
    console.error = (line) => lines.push(line);
    logServerError("request.error", error, { route: "/feeds", status: 500 });
  } finally {
    console.error = errorLog;
  }
  assert.equal(lines.length, 1);
  assert.doesNotMatch(lines[0], /token|secret|Users/);
  assert.match(lines[0], /"event":"request.error"/);
  assert.equal(errorDetails("sensitive non-Error value").type, "NonError");
});
