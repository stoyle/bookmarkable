import assert from "node:assert/strict";
import { captureIssue, duplicateKey } from "../src/lib/library-health.ts";

Deno.test("health separates missing, blocked, timed-out and unknown captures", () => {
  assert.equal(captureIssue("http_410"), "gone");
  assert.equal(captureIssue("http_401"), "blocked");
  assert.equal(captureIssue("http_429"), "blocked");
  assert.equal(captureIssue("timeout"), "timeout");
  assert.equal(captureIssue(null), "other");
  assert.equal(captureIssue("http_500"), "other");
});

Deno.test("likely duplicates only strip common tracking params", () => {
  assert.equal(
    duplicateKey("https://example.org/?id=a%26b&utm_campaign=x&fbclid=y#ref"),
    "https://example.org/?id=a%26b#ref",
  );
  assert.equal(
    duplicateKey("https://example.org/?utm_source=x"),
    "https://example.org/",
  );
  assert.equal(
    duplicateKey("https://example.org/?id=42#ref"),
    "https://example.org/?id=42#ref",
  );
});
