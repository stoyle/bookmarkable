import assert from "node:assert/strict";
import { developmentUserForRequest } from "../src/lib/server/accounts.ts";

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
