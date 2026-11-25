import assert from "node:assert/strict";
import {
  legacyLibraryRedirect,
  libraryDestination,
  libraryQuery,
  libraryReturn,
  libraryUrl,
  readLibraryFilters,
} from "../src/lib/library-url.ts";
import { savedSearchPath } from "../src/lib/saved-search.ts";
import { canPrefixSearch } from "../src/lib/server/search-query.ts";

const url = (path: string) => new URL(path, "https://bookmarkable.test");

Deno.test("main navigation keeps the active destination across filters and feed subpages", () => {
  const destination = (path: string) => libraryDestination(url(path));
  assert.equal(destination("/read-later?sort=oldest"), "queue");
  assert.equal(destination("/library?tag=news"), "library");
  assert.equal(destination("/starred?status=read"), "starred");
  assert.equal(
    libraryReturn("/?view=starred&tag=books"),
    "/starred?tag=books",
  );
  assert.equal(destination("/trash"), "trash");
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
    "/read-later?q=train&tag=trips",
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
    "/read-later?q=bl%C3%A5&tag=norsk&host=example.org&sort=oldest&page=2";
  assert.equal(libraryReturn(from), from);
  assert.equal(libraryReturn("/?view=queue&status=read"), "/read-later");
  assert.equal(
    libraryReturn("/?view=archive&sort=oldest&status=read"),
    "/library?status=read",
  );
  assert.equal(readLibraryFilters(url("/library?page=-1")).page, 1);
});

Deno.test("repeat tag query parameters keep combinations and remove duplicates", () => {
  const from = "/?tag=wood&tag=Norwegian&tag=wood";
  const filters = readLibraryFilters(url(from));
  assert.deepEqual(filters.tags, ["wood", "norwegian"]);
  assert.equal(libraryReturn(from), "/library?tag=wood&tag=norwegian");
});

Deno.test("the library has an explicit unfiltered URL and existing filtered links still work", () => {
  assert.equal(libraryUrl(), "/library");
  assert.equal(libraryReturn("/"), "/library");
  assert.equal(libraryUrl({ view: "queue" }), "/read-later");
  assert.equal(
    readLibraryFilters(url("/?q=old")).view,
    "library",
  );
});

Deno.test("legacy library URLs redirect to their matching section with filters", () => {
  for (
    const [oldPath, destination] of [
      ["/", "/read-later"],
      [
        "/?view=queue&tag=web&sort=oldest&page=2",
        "/read-later?tag=web&sort=oldest&page=2",
      ],
      ["/?view=starred&status=read", "/starred?status=read"],
      ["/?view=trash", "/trash"],
      ["/?q=web", "/library?q=web"],
      ["/starred?view=trash&tag=web", "/starred?tag=web"],
    ]
  ) {
    assert.equal(legacyLibraryRedirect(url(oldPath)), destination);
  }
  assert.equal(legacyLibraryRedirect(url("/read-later?tag=web")), undefined);
});

Deno.test("saved searches resolve old and new paths and reject unrelated destinations", () => {
  assert.equal(
    savedSearchPath("/?view=queue&tag=web&page=3"),
    "/read-later?tag=web",
  );
  assert.equal(savedSearchPath("/starred?q=web&page=2"), "/starred?q=web");
  assert.equal(savedSearchPath("/trash?tag=web"), null);
  assert.equal(savedSearchPath("/feeds?q=web"), null);
  assert.equal(savedSearchPath("//elsewhere.test/read-later"), null);
});
