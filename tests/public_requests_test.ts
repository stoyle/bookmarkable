import { test } from "node:test";
import assert from "node:assert/strict";
import {
  accountFromSession,
  SessionLookupBusy,
} from "../src/lib/server/accounts.ts";
import { sessionDatabase } from "../src/lib/server/db.ts";
import {
  readPublicRequestText,
  requestRateLimit,
} from "../src/lib/server/public-requests.ts";

test("public request limits cap each address and the total before database work", () => {
  const limited = requestRateLimit(3, 2, 1000);
  assert.equal(limited("first", 100), false);
  assert.equal(limited("first", 200), false);
  assert.equal(limited("first", 300), true);
  assert.equal(limited("second", 400), false);
  assert.equal(limited("third", 1099), true);
  assert.equal(limited("third", 1100), false);
});

test("public body limits reject oversized headers and stop reading excess bytes", async () => {
  const url = "https://bookmarkable.test/auth";
  const oversized = new Request(url, {
    method: "POST",
    headers: { "content-length": "100" },
    body: "hello",
  });
  assert.deepEqual(await readPublicRequestText(oversized, 5), { status: 413 });
  assert.equal(oversized.bodyUsed, false);

  const bytes = new TextEncoder().encode("blå");
  function request() {
    return new Request(url, {
      method: "POST",
      duplex: "half",
      body: new ReadableStream({
        start(controller) {
          controller.enqueue(bytes.slice(0, 3));
          controller.enqueue(bytes.slice(3));
          controller.close();
        },
      }),
    });
  }
  assert.deepEqual(await readPublicRequestText(request(), 4), { text: "blå" });
  assert.deepEqual(await readPublicRequestText(request(), 3), { status: 413 });
});

test("public body deadlines release a stalled reader", async () => {
  const request = new Request("https://bookmarkable.test/contact", {
    method: "POST",
    duplex: "half",
    body: new ReadableStream({}),
  });
  const deadline = new AbortController();
  const result = readPublicRequestText(request, 24 * 1024, deadline.signal);
  deadline.abort();
  assert.deepEqual(await result, { status: 408 });
  assert.equal(request.body?.locked, false);
});

test("session lookup admission shares pending work and rejects excess distinct sessions", async () => {
  const originalUrl = process.env.DATABASE_URL;
  process.env.DATABASE_URL = "postgres://localhost/bookmarkable_test";
  const pool = sessionDatabase();
  const originalQuery = pool.query;
  let queries = 0;
  const result = Promise.withResolvers<{ rows: [] }>();
  Object.defineProperty(pool, "query", {
    configurable: true,
    value: () => {
      queries++;
      return result.promise;
    },
  });
  const token = (index: number) => index.toString(16).padStart(64, "0");
  let pending: Promise<unknown>[] = [];
  try {
    assert.equal(await accountFromSession("invalid"), undefined);
    pending = Array.from(
      { length: 8 },
      (_, index) => accountFromSession(token(index)),
    );
    pending.push(accountFromSession(token(0)));
    await assert.rejects(accountFromSession(token(8)), SessionLookupBusy);
    assert.equal(queries, 8);
    result.resolve({ rows: [] });
    await Promise.all(pending);
    assert.equal(await accountFromSession(token(8)), undefined);
    assert.equal(queries, 9);
  } finally {
    result.resolve({ rows: [] });
    await Promise.allSettled(pending);
    Object.defineProperty(pool, "query", { value: originalQuery });
    if (originalUrl === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = originalUrl;
  }
});
