import { test } from "node:test";
import assert from "node:assert/strict";
import { createFeedDocumentCache } from "../src/lib/server/feed-document-cache.ts";

const url = "https://example.org/article";
const signal = new AbortController().signal;

test("feed documents are isolated by account, URL and layout and expire after five minutes", async () => {
  let time = Date.now();
  let downloads = 0;
  const cache = createFeedDocumentCache(
    (url) =>
      Promise.resolve({
        document: { url, html: String(++downloads) },
        expires: time + 1_000_000,
      }),
    undefined,
    () => time,
  );
  await cache.get("owner", url, "private", signal);
  assert.equal((await cache.get("owner", url, "original", signal)).html, "2");
  assert.equal((await cache.get("member", url, "private", signal)).html, "3");
  assert.equal(
    (await cache.get("owner", url + "?updated", "private", signal)).html,
    "4",
  );
  time += 299_999;
  assert.equal((await cache.get("owner", url, "private", signal)).html, "1");
  time += 1;
  assert.equal((await cache.get("owner", url, "private", signal)).html, "5");
});

test("publisher expiry and failed or non-cacheable responses remain retryable", async () => {
  let time = Date.now();
  let downloads = 0;
  const cache = createFeedDocumentCache(
    (url) => {
      downloads++;
      if (downloads === 1) return Promise.reject(new Error("Unavailable"));
      return Promise.resolve({
        document: { url, html: String(downloads) },
        expires: downloads === 2 ? 0 : time + 100,
      });
    },
    undefined,
    () => time,
  );
  await assert.rejects(
    cache.get("owner", url, "reader", signal),
    /Unavailable/,
  );
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "2");
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "3");
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "3");
  time += 100;
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "4");
});

test("reading cannot grow the feed document cache past the byte budget", async () => {
  let downloads = 0;
  const cache = createFeedDocumentCache(
    (url) =>
      Promise.resolve({
        document: { url, html: `Article ${++downloads}`.padEnd(180, " ") },
        expires: Date.now() + 5000,
      }),
    { capacity: 600, maximumEntries: 24 },
  );
  await cache.get("owner", url, "original", signal);
  await cache.get("owner", url + "/next", "original", signal);
  assert.match(
    (await cache.get("owner", url + "/next", "original", signal)).html,
    /Article 2/,
  );
  assert.match(
    (await cache.get("owner", url, "original", signal)).html,
    /Article 3/,
  );
});
