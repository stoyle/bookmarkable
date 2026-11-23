import assert from "node:assert/strict";
import {
  libraryDestination,
  libraryQuery,
  libraryReturn,
  libraryUrl,
  readLibraryFilters,
} from "../src/lib/library-url.ts";
import { canPrefixSearch } from "../src/lib/server/search-query.ts";

Deno.test("main navigation keeps the active destination across filters and feed subpages", () => {
  const destination = (path: string) =>
    libraryDestination(new URL(path, "https://bookmarkable.test"));
  assert.equal(destination("/?view=queue&sort=oldest"), "queue");
  assert.equal(destination("/?view=library&tag=news"), "library");
  assert.equal(destination("/?view=starred&status=read"), "starred");
  assert.equal(
    libraryReturn("/?view=starred&tag=books"),
    "/?view=starred&tag=books",
  );
  assert.equal(destination("/?view=trash"), "trash");
  assert.equal(destination("/feeds?feed=example"), "feeds");
  assert.equal(destination("/feeds/manage"), "feeds");
  assert.equal(destination("/capture/iphone"), "more");
  assert.equal(destination("/admin/inbox"), "more");
});

Deno.test("live search normalizes input the same way as a library request", () => {
  assert.equal(libraryQuery("  brook\0lyn  "), "brooklyn");
  assert.equal(libraryQuery("x".repeat(400)).length, 300);
  assert.equal(
    libraryUrl({
      view: "queue",
      query: libraryQuery(" train "),
      tags: ["trips"],
    }),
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
    "/?status=read",
  );
  assert.equal(readLibraryFilters(new URLSearchParams("page=-1")).page, 1);
});

Deno.test("repeat tag query parameters keep combinations and remove duplicates", () => {
  const from = "/?tag=wood&tag=Norwegian&tag=wood";
  const filters = readLibraryFilters(new URLSearchParams(from.slice(2)));
  assert.deepEqual(filters.tags, ["wood", "norwegian"]);
  assert.equal(libraryReturn(from), "/?tag=wood&tag=norwegian");
});

Deno.test("the library has an explicit unfiltered URL and existing filtered links still work", () => {
  assert.equal(libraryUrl(), "/?view=library");
  assert.equal(libraryReturn("/"), "/?view=library");
  assert.equal(libraryUrl({ view: "queue" }), "/?view=queue");
  assert.equal(
    readLibraryFilters(new URLSearchParams("q=old")).view,
    "library",
  );
});
