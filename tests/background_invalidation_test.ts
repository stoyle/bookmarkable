import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  backgroundInvalidation,
  capturePolling,
} from "../src/lib/background-invalidation.ts";

test("bookmark and feed updates wait for the current navigation", () => {
  let navigating = true;
  const invalidated: string[][] = [];
  const updates = backgroundInvalidation(
    () => navigating,
    (resources) => invalidated.push([...resources]),
  );

  updates.request("app:library", "app:unread");
  updates.request("app:feeds", "app:unread");
  assert.deepEqual(invalidated, []);

  navigating = false;
  updates.flush();
  updates.flush();
  assert.deepEqual(invalidated, [["app:library", "app:unread", "app:feeds"]]);
  updates.request("app:feeds");
  assert.deepEqual(invalidated.at(-1), ["app:feeds"]);
});

test("pending changes are dropped when the session ends", () => {
  let hidden = true;
  const invalidated: string[] = [];
  const updates = backgroundInvalidation(
    () => hidden,
    (resources) => invalidated.push(...resources),
  );
  updates.request("app:library");
  updates.clear();
  hidden = false;
  updates.flush();
  assert.deepEqual(invalidated, []);
});

test("update keys use the same URL serialization as the router", () => {
  const invalidated: string[] = [];
  const updates = backgroundInvalidation(
    () => false,
    (resources) => invalidated.push(...resources),
  );
  updates.request(
    "https://BOOKMARKABLE.test:443",
    "https://bookmarkable.test/",
  );
  assert.deepEqual(invalidated, ["https://bookmarkable.test/"]);
});

test("feed views refresh their saved-bookmark status on library changes", async () => {
  for (const route of ["(library)/feeds", "feeds/read/[id]"]) {
    const source = await readFile(
      new URL(`../src/routes/${route}/+page.server.ts`, import.meta.url),
      "utf8",
    );
    assert.match(source, /depends\([^)]*"app:library"/, route);
  }
});

test("capture polling runs only while jobs can progress", () => {
  assert.equal(
    capturePolling({ pending: 0, fetching: 0, paused: false }),
    false,
  );
  assert.equal(
    capturePolling({ pending: 1, fetching: 0, paused: false }),
    true,
  );
  assert.equal(
    capturePolling({ pending: 1, fetching: 0, paused: true }),
    false,
  );
  assert.equal(capturePolling({ pending: 0, fetching: 1, paused: true }), true);
});

test("a bookmark refresh queued while hidden runs once on return", () => {
  let hidden = true;
  const invalidated: string[] = [];
  const updates = backgroundInvalidation(
    () => hidden,
    (resources) => invalidated.push(...resources),
  );
  updates.request("app:library");
  updates.request("app:library");
  assert.deepEqual(invalidated, []);
  hidden = false;
  updates.flush();
  updates.flush();
  assert.deepEqual(invalidated, ["app:library"]);
});
