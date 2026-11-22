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
    const prefetch = cache.warm("/current");
    assert.strictEqual(cache.warm("/current"), prefetch);
    const foreground = cache.load("/current");
    assert.strictEqual(await prefetch, await foreground);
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

Deno.test("opening a neighbor retries a busy prefetch in the foreground", async () => {
  const cache = liveReaderCache();
  const realFetch = globalThis.fetch;
  const warmResponse = Promise.withResolvers<Response>();
  const speculativeRequests: boolean[] = [];
  globalThis.fetch = (_url, init) => {
    const speculative = new Headers(init?.headers).has(
      "x-bookmarkable-prefetch",
    );
    speculativeRequests.push(speculative);
    return speculative ? warmResponse.promise : Promise.resolve(
      Response.json({
        html: "<p>Article</p>",
        cacheUntil: Date.now() + 60_000,
      }),
    );
  };
  try {
    const warming = assert.rejects(cache.warm("/next"), /prefetch unavailable/);
    const opening = cache.load("/next");
    warmResponse.resolve(Response.json({ error: "Busy" }, { status: 429 }));
    await warming;
    assert.equal((await opening).html, "<p>Article</p>");
    assert.deepEqual(speculativeRequests, [true, false]);
  } finally {
    cache.retain([]);
    globalThis.fetch = realFetch;
  }
});
