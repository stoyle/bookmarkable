import assert from "node:assert/strict";
import { createFeedDocumentCache } from "../src/lib/server/feed-document-cache.ts";

const url = "https://example.org/article";
const signal = new AbortController().signal;

Deno.test("a reader joins a warm-up and leaving does not cancel the shared download", async () => {
  const gate = Promise.withResolvers<void>();
  let downloads = 0;
  const cache = createFeedDocumentCache(async (url) => {
    downloads++;
    await gate.promise;
    return { document: { url, html: "Article" }, expires: Date.now() + 1000 };
  });
  const warm = cache.warm("owner", url, "reader");
  const leave = new AbortController();
  const departing = cache.get("owner", url, "reader", leave.signal);
  const active = cache.get("owner", url, "reader", signal);
  leave.abort();
  await assert.rejects(departing, { name: "AbortError" });
  gate.resolve();
  await warm;
  assert.equal((await active).html, "Article");
  assert.equal(
    (await cache.get("owner", url, "reader", signal)).html,
    "Article",
  );
  assert.equal(downloads, 1);
});

Deno.test("feed documents are isolated by account, URL and layout and expire after five minutes", async () => {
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
  await cache.warm("owner", url, "private");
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

Deno.test("publisher expiry and failed or non-cacheable responses remain retryable", async () => {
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
  await assert.rejects(cache.warm("owner", url, "reader"), /Unavailable/);
  const warm = cache.warm("owner", url, "reader");
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "3");
  await warm;
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "3");
  time += 100;
  assert.equal((await cache.get("owner", url, "reader", signal)).html, "4");
});

Deno.test("warming cannot grow the feed document cache past the byte budget", async () => {
  let downloads = 0;
  const cache = createFeedDocumentCache(
    (url) =>
      Promise.resolve({
        document: { url, html: `Article ${++downloads}`.padEnd(180, " ") },
        expires: Date.now() + 5000,
      }),
    { capacity: 600, maximumEntries: 24 },
  );
  await cache.warm("owner", url, "original");
  await cache.warm("owner", url + "/next", "original");
  assert.match(
    (await cache.get("owner", url + "/next", "original", signal)).html,
    /Article 2/,
  );
  assert.match(
    (await cache.get("owner", url, "original", signal)).html,
    /Article 3/,
  );
});

Deno.test("a slow speculative request gives way to a foreground read", async () => {
  let downloads = 0;
  const cache = createFeedDocumentCache((url, _kind, signal) => {
    downloads++;
    if (downloads > 1) {
      return Promise.resolve({
        document: { url, html: "Foreground article" },
        expires: Date.now() + 5000,
      });
    }
    return new Promise((_, reject) => {
      const timer = setTimeout(
        () => reject(new Error("Warm-up timed out")),
        5000,
      );
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(signal.reason);
      }, { once: true });
    });
  });
  const finishedWarm = assert.rejects(cache.warm("owner", url, "reader"), {
    name: "AbortError",
  });
  assert.equal(
    (await cache.get("owner", url, "reader", signal)).html,
    "Foreground article",
  );
  await finishedWarm;
  assert.equal(downloads, 2);
});

Deno.test("a transient failure from a joined warm-up falls back to the foreground request", async () => {
  const initial = Promise.withResolvers<never>();
  let downloads = 0;
  const cache = createFeedDocumentCache((url) => {
    if (++downloads === 1) return initial.promise;
    return Promise.resolve({
      document: { url, html: "Article recovered" },
      expires: Date.now() + 1000,
    });
  });
  const warm = assert.rejects(
    cache.warm("owner", url, "reader"),
    /Disconnected/,
  );
  const get = cache.get("owner", url, "reader", signal);
  initial.reject(new Error("Disconnected"));
  await warm;
  assert.equal((await get).html, "Article recovered");
  assert.equal(downloads, 2);
});
