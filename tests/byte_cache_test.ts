import { test } from "node:test";
import assert from "node:assert/strict";
import { byteCache } from "../src/lib/server/byte-cache.ts";

test("cache counts keys and evicts the least recently used payload", () => {
  const cache = byteCache<string>({ capacity: 12, maximumEntries: 3 }, () => 0);
  cache.set("a", "AA", 4, 60000);
  cache.set("b", "BB", 4, 60000);
  assert.equal(cache.get("a"), "AA");
  cache.set("c", "CC", 4, 60000);
  assert.equal(cache.get("b"), undefined);
  assert.equal(cache.get("a"), "AA");
  cache.set("a", "too large", 18, 60000);
  assert.equal(cache.get("a"), undefined);
  assert.equal(cache.get("c"), "CC");
});

test("cache limits entry count and never extends expiry on access", () => {
  let now = 0;
  const cache = byteCache<number>(
    { capacity: 1000, maximumEntries: 2 },
    () => now,
  );
  cache.set("a", 1, 8, 60000);
  cache.set("b", 2, 8, 60000);
  cache.set("c", 3, 8, 90000);
  assert.equal(cache.get("a"), undefined);
  now = 59999;
  assert.equal(cache.get("b"), 2);
  now++;
  assert.equal(cache.get("b"), undefined);
  cache.set("c", 4, 8, now);
  assert.equal(cache.get("c"), undefined);
});
