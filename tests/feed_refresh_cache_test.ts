import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import type { IncomingHttpHeaders } from "node:http";
import { readFeedRefresh } from "../src/lib/server/feed-refresh-cache.ts";

test("public snapshots can be shared but personalized and manual refreshes are independent", async () => {
  const signal = new AbortController().signal;
  const scenarios: [string, IncomingHttpHeaders, boolean, number][] = [
    ["public", { "cache-control": "public, max-age=60" }, false, 1],
    ["private", { "cache-control": "private, max-age=60" }, false, 2],
    ["query?key=fixture", { "cache-control": "public" }, false, 2],
    ["cookie", { "cache-control": "public", vary: "Cookie" }, false, 2],
    [
      "set-cookie",
      { "cache-control": "public", "set-cookie": ["fixture=1"] },
      false,
      2,
    ],
    ["no-store", { "cache-control": "public, no-store" }, false, 2],
    ["expired", { "cache-control": "public, max-age=60", age: "61" }, false, 2],
    ["manual", { "cache-control": "public" }, true, 2],
  ];
  for (const [path, headers, manual, expected] of scenarios) {
    let calls = 0;
    const url = `https://feeds.example.test/${path}`;
    const download = (url: string) => {
      calls++;
      return Promise.resolve({
        url,
        source: Buffer.from(
          "<rss><channel><title>Example</title></channel></rss>",
        ),
        contentType: "application/rss+xml",
        encoding: "identity",
        transferredBytes: 0,
        notModified: false,
        headers,
      });
    };
    await Promise.all([
      readFeedRefresh(url, undefined, signal, download, manual),
      readFeedRefresh(url, undefined, signal, download, manual),
    ]);
    assert.equal(calls, expected, path);
  }
});

test("canceling a concurrent refresh leaves the original download usable", async () => {
  const url = "https://feeds.example.test/cancel";
  const request = new AbortController();
  const response = Promise.withResolvers<void>();
  let calls = 0;
  const download = async () => {
    calls++;
    await response.promise;
    return {
      url,
      source: Buffer.from(
        "<rss><channel><title>Example</title></channel></rss>",
      ),
      contentType: "application/rss+xml",
      encoding: "identity",
      transferredBytes: 0,
      notModified: false,
      headers: { "cache-control": "public" },
    };
  };
  const leader = readFeedRefresh(
    url,
    undefined,
    new AbortController().signal,
    download,
    false,
  );
  try {
    const follower = readFeedRefresh(
      url,
      undefined,
      request.signal,
      download,
      false,
    );
    request.abort();
    await assert.rejects(follower, { name: "AbortError" });
    assert.equal(calls, 1);
  } finally {
    response.resolve();
    await leader;
  }
});
