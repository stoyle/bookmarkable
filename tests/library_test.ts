import assert from "node:assert/strict";
import {
  libraryQuery,
  libraryReturn,
  libraryUrl,
  readLibraryFilters,
} from "../src/lib/library-url.ts";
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

Deno.test("filters survive return links and only apply where meaningful", () => {
  const from =
    "/?view=queue&q=bl%C3%A5&tag=norsk&host=example.org&sort=oldest&page=2";
  assert.equal(libraryReturn(from), from);
  assert.equal(libraryReturn("/?view=queue&status=read"), "/?view=queue");
  assert.equal(
    libraryReturn("/?view=archive&sort=oldest&status=read"),
    "/?view=archive&status=read",
  );
  assert.equal(readLibraryFilters(new URLSearchParams("page=-1")).page, 1);
});
