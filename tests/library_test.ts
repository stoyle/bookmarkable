import assert from "node:assert/strict";
import { libraryQuery, libraryUrl } from "../src/lib/library-url.ts";
import { canPrefixSearch } from "../src/lib/server/search-query.ts";

Deno.test("live search normalizes input the same way as a library request", () => {
  assert.equal(libraryQuery("  brook\0lyn  "), "brooklyn");
  assert.equal(libraryQuery("x".repeat(400)).length, 300);
  assert.equal(
    libraryUrl({ view: "queue", query: libraryQuery(" train "), tag: "trips" }),
    "/?view=queue&q=train&tag=trips",
  );
});

Deno.test("only plain search terms opt into partial-word matches", () => {
  assert.equal(canPrefixSearch("oak tr"), true);
  assert.equal(canPrefixSearch("blåbær"), true);
  assert.equal(canPrefixSearch("oak OR birch"), false);
  assert.equal(canPrefixSearch('"oak trail"'), false);
  assert.equal(canPrefixSearch("oak -birch"), false);
  assert.equal(canPrefixSearch("example.org"), false);
  assert.equal(canPrefixSearch(""), false);
});
