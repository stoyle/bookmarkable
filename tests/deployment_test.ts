import assert from "node:assert/strict";
import { deploymentMetadata } from "../src/lib/server/deployment.ts";

Deno.test("deployment metadata exposes a normalized timestamp and Git SHA", () => {
  assert.deepEqual(
    deploymentMetadata("AB".repeat(20), "2026-11-23T11:30:00+01:00"),
    { deployedAt: "2026-11-23T10:30:00Z", revision: "ab".repeat(20) },
  );
  assert.equal(deploymentMetadata("cd".repeat(32)).revision, "cd".repeat(32));
});

Deno.test("missing or invalid deployment metadata is treated as unavailable", () => {
  const unavailable = { deployedAt: null, revision: null };
  assert.deepEqual(deploymentMetadata(), unavailable);
  assert.deepEqual(
    deploymentMetadata("not a Git SHA", "2026-11-23T11:30:00"),
    unavailable,
  );
});
