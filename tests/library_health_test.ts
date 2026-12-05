import { test } from "node:test";
import assert from "node:assert/strict";
import {
  archiveBlockCode,
  publisherCaptureNotice,
  publisherLiveNotice,
} from "../src/lib/publisher-capture-notice.ts";
import {
  captureIssue,
  duplicateKey,
  issueExplanation,
  issueLabel,
} from "../src/lib/library-health.ts";

test("health separates missing, blocked, timed-out and unknown captures", () => {
  assert.equal(captureIssue("http_410"), "gone");
  assert.equal(captureIssue("http_401"), "blocked");
  assert.equal(captureIssue("http_429"), "blocked");
  assert.equal(captureIssue("timeout"), "timeout");
  assert.equal(captureIssue("http_504"), "timeout");
  assert.equal(captureIssue(null), "other");
  assert.equal(captureIssue("http_500"), "other");
});

test("capture explanations distinguish download, parsing, and publisher failures", () => {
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
    /avoid saving a copy/,
  );
  assert.deepEqual(
    publisherCaptureNotice(archiveBlockCode("header", "nocache"))?.technical,
    { directive: "nocache", source: "X-Robots-Tag HTTP header" },
  );
  assert.deepEqual(
    publisherCaptureNotice(archiveBlockCode("meta", "noarchive"))?.technical,
    { directive: "noarchive", source: "HTML robots meta tag" },
  );
  assert.equal(
    publisherCaptureNotice("robots_disallowed")?.technical?.directive,
    "Disallow",
  );
  assert.equal(
    publisherCaptureNotice("publisher_archive_blocked")?.technical?.directive,
    undefined,
  );
});

test("live notices distinguish archive restrictions from blocked downloads", () => {
  const code = archiveBlockCode("header", "noarchive");
  const capture = publisherCaptureNotice(code);
  const live = publisherLiveNotice(code);
  assert.equal(live?.title, "Reading live from the publisher");
  assert.equal(live?.detail, capture?.detail);
  assert.deepEqual(live?.technical, capture?.technical);
  assert.equal(publisherLiveNotice("robots_disallowed"), undefined);
  assert.equal(publisherLiveNotice("http_403"), undefined);
});

test("likely duplicates only strip common tracking params", () => {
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
