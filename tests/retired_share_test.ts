import { test } from "node:test";
import assert from "node:assert/strict";
import { GET, HEAD } from "../src/routes/share/[token]/+server.ts";

test("retired share links return only a non-cacheable gone response", async () => {
  const response = GET();
  const head = HEAD();
  for (const result of [response, head]) {
    assert.equal(result.status, 410);
    assert.equal(result.headers.get("Cache-Control"), "private, no-store");
  }
  assert.equal(
    await response.text(),
    "This share link is no longer available.",
  );
  assert.equal(await head.text(), "");
});
