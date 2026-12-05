import { test } from "node:test";
import assert from "node:assert/strict";
import { securityEvent } from "../src/lib/server/security-events.ts";

test("security events keep alerts and counts without logging account identifiers", () => {
  const lines: string[] = [];
  const originalWarn = console.warn;
  try {
    console.warn = (line: string) => lines.push(line);
    const input = {
      actor: "member-1",
      target: "member-2",
      count: 2,
      alert: true,
    };
    securityEvent("sessions_revoked", input);
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(lines.length, 1);
  const { at, ...event } = JSON.parse(lines[0]);
  assert.ok(Number.isFinite(Date.parse(at)));
  assert.deepEqual(event, {
    type: "security",
    event: "sessions_revoked",
    outcome: "success",
    count: 2,
    alert: true,
  });
});
