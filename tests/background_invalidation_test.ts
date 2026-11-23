import assert from "node:assert/strict";
import { backgroundInvalidation } from "../src/lib/background-invalidation.ts";

Deno.test("bookmark and feed updates wait for the current navigation", () => {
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

Deno.test("pending changes are dropped when the session ends", () => {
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

Deno.test("update keys use the same URL serialization as the router", () => {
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

Deno.test("feed views refresh their saved-bookmark status on library changes", async () => {
  for (const route of ["(library)/feeds", "feeds/read/[id]"]) {
    const source = await Deno.readTextFile(
      new URL(`../src/routes/${route}/+page.server.ts`, import.meta.url),
    );
    assert.match(source, /depends\([^)]*"app:library"/, route);
  }
});
