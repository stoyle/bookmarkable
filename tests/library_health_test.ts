import assert from "node:assert/strict";
import {
  archiveBlockCode,
  publisherCaptureNotice,
} from "../src/lib/publisher-capture-notice.ts";
import {
  captureIssue,
  duplicateKey,
  issueExplanation,
  issueLabel,
} from "../src/lib/library-health.ts";

Deno.test("health separates missing, blocked, timed-out and unknown captures", () => {
  assert.equal(captureIssue("http_410"), "gone");
  assert.equal(captureIssue("http_401"), "blocked");
  assert.equal(captureIssue("http_429"), "blocked");
  assert.equal(captureIssue("timeout"), "timeout");
  assert.equal(captureIssue("http_504"), "timeout");
  assert.equal(captureIssue(null), "other");
  assert.equal(captureIssue("http_500"), "other");
});

Deno.test("capture explanations distinguish download, parsing, and publisher failures", () => {
  assert.match(issueExplanation("extraction_failed"), /page downloaded/);
  assert.match(issueExplanation("too_many_redirects"), /destination URL/);
  assert.match(
    issueExplanation("http_503"),
    /publisher reported a server error/,
  );
  assert.match(issueExplanation("unavailable"), /No specific reason/);
  assert.equal(issueLabel("content_too_large"), "Page too large");
  assert.equal(
    captureIssue(archiveBlockCode("header", "noarchive")),
    "blocked",
  );
  assert.match(
    issueExplanation(archiveBlockCode("header", "nocache")),
    /nocache directive in the X-Robots-Tag HTTP header/,
  );
  assert.match(
    issueExplanation(archiveBlockCode("meta", "noarchive")),
    /noarchive directive in an HTML robots meta tag/,
  );
  assert.match(
    issueExplanation("robots_disallowed"),
    /Disallow rule in robots.txt/,
  );
  assert.equal(
    publisherCaptureNotice("publisher_archive_blocked")?.directive,
    undefined,
  );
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
