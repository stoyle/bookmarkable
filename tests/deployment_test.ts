import { test } from "node:test";
import assert from "node:assert/strict";
import { formatDeploymentTime } from "../src/lib/deployment-time.ts";
import { deploymentMetadata } from "../src/lib/server/deployment.ts";

test("deployment metadata exposes a normalized timestamp and Git SHA", () => {
  assert.deepEqual(
    deploymentMetadata("AB".repeat(20), "2026-11-23T11:30:00+01:00"),
    { deployedAt: "2026-11-23T10:30:00Z", revision: "ab".repeat(20) },
  );
  assert.equal(deploymentMetadata("cd".repeat(32)).revision, "cd".repeat(32));
});

test("missing or invalid deployment metadata is treated as unavailable", () => {
  const unavailable = { deployedAt: null, revision: null };
  assert.deepEqual(deploymentMetadata(), unavailable);
  assert.deepEqual(
    deploymentMetadata("not a Git SHA", "2026-11-23T11:30:00"),
    unavailable,
  );
});

test("deployment time uses the selected time zone without a zone suffix", () => {
  const timestamp = "2026-11-23T23:30:00Z";
  assert.equal(
    formatDeploymentTime(timestamp, "Europe/Oslo"),
    "24 Nov 2026, 00:30",
  );
  assert.equal(
    formatDeploymentTime(timestamp, "America/New_York"),
    "23 Nov 2026, 18:30",
  );
});
