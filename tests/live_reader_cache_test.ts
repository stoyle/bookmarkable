import assert from "node:assert/strict";
import { liveReaderCache } from "../src/lib/live-reader-cache.ts";

Deno.test("bookmark navigation reuses adjacent downloads and drops expired or restricted articles", async () => {
  const cache = liveReaderCache();
  const realFetch = globalThis.fetch;
  let calls = 0;
  globalThis.fetch = ((url: string) => {
    calls++;
    return Promise.resolve(Response.json({
      html: "<p>Article</p>",
      cacheUntil: url === "/current" ? Date.now() + 60_000 : 0,
    }));
  }) as typeof fetch;
  try {
    const prefetch = cache.load("/current");
    assert.strictEqual(cache.load("/current"), prefetch);
    await prefetch;
    await cache.load("/current");
    assert.equal(calls, 1);

    await cache.load("/restricted");
    await cache.load("/restricted");
    assert.equal(calls, 3);

    cache.retain(["/different"]);
    await cache.load("/current");
    assert.equal(calls, 4);
  } finally {
    cache.retain([]);
    globalThis.fetch = realFetch;
  }
});
