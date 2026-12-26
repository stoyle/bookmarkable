import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { listThumbnailLoader } from "../src/lib/server/list-thumbnail.ts";
import { publisherDomainPolicy } from "../src/lib/server/publisher-domains.ts";

test("list thumbnails wait for a download slot and skip canceled requests", async () => {
  const pending: (() => void)[] = [];
  const starts: string[] = [];
  const raster = { source: Buffer.from("picture"), type: "image/jpeg" };
  const load = listThumbnailLoader((url) => {
    starts.push(url);
    return new Promise((resolve) => pending.push(() => resolve(raster)));
  });
  const requests = Array.from({ length: 12 }, () => new AbortController());
  const results = requests.map((request, index) =>
    load(String(index), publisherDomainPolicy(), request.signal),
  );
  assert.deepEqual(starts, ["0", "1", "2", "3"]);
  const canceled = assert.rejects(results[5], { name: "AbortError" });
  requests[5].abort();
  await canceled;

  for (let i = 0; i < 4; i++) pending.shift()!();
  await Promise.all(results.slice(0, 4));
  assert.deepEqual(starts, ["0", "1", "2", "3", "4", "6", "7", "8"]);
  for (let i = 0; i < 4; i++) pending.shift()!();
  await Promise.all([results[4], ...results.slice(6, 9)]);
  assert.deepEqual(starts.slice(-3), ["9", "10", "11"]);
  for (const resolve of pending) resolve();
  assert.deepEqual(await Promise.all(results.slice(9)), [
    raster,
    raster,
    raster,
  ]);
});
