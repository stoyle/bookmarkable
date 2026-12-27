import {
  listSpan,
  listWindowUrl,
  shiftListWindow,
} from "../src/lib/list-window.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  libraryDestination,
  libraryQuery,
  libraryReturn,
  libraryUrl,
  readerReturn,
  readerUrl,
  readLibraryFilters,
} from "../src/lib/library-url.ts";
import { hiddenCollectionCount } from "../src/lib/collections.ts";
import { savedSearchPath } from "../src/lib/saved-search.ts";
import { canPrefixSearch } from "../src/lib/server/search-query.ts";

const url = (path: string) => new URL(path, "https://bookmarkable.test");

test("main navigation keeps the active destination across filters and feed subpages", () => {
  const destination = (path: string) => libraryDestination(url(path));
  assert.equal(destination("/read-later?sort=oldest"), "queue");
  assert.equal(destination("/library?tag=news"), "library");
  assert.equal(destination("/starred?status=read"), "starred");
  assert.equal(libraryReturn("/?view=starred&tag=books"), "/starred?tag=books");
  assert.equal(destination("/trash"), "trash");
  assert.equal(destination("/feeds?feed=example"), "feeds");
  assert.equal(destination("/feeds/manage"), "feeds");
  assert.equal(destination("/capture/iphone"), "more");
  assert.equal(destination("/admin/inbox"), "more");
});

test("live search normalizes input the same way as a library request", () => {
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

test("only plain search terms opt into partial-word matches", () => {
  assert.equal(canPrefixSearch("oak tr"), true);
  assert.equal(canPrefixSearch("blåbær"), true);
  assert.equal(canPrefixSearch("oak OR birch"), false);
  assert.equal(canPrefixSearch('"oak trail"'), false);
  assert.equal(canPrefixSearch("oak -birch"), false);
  assert.equal(canPrefixSearch("example.org"), false);
  assert.equal(canPrefixSearch(""), false);
});

test("filters survive return links and only apply where meaningful", () => {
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

test("repeat tag query parameters keep combinations and remove duplicates", () => {
  const from = "/library?tag=wood&tag=Norwegian&tag=wood";
  const filters = readLibraryFilters(url(from));
  assert.deepEqual(filters.tags, ["wood", "norwegian"]);
  assert.equal(libraryReturn(from), "/library?tag=wood&tag=norwegian");
});

test("the library has an explicit unfiltered URL and existing filtered links still work", () => {
  assert.equal(libraryUrl(), "/library");
  assert.equal(libraryReturn("/"), "/library");
  assert.equal(libraryUrl({ view: "queue" }), "/read-later");
  assert.equal(readLibraryFilters(url("/?q=old")).view, "library");
});

test("the path determines the section regardless of obsolete view parameters", () => {
  const location = url("/starred?view=trash&tag=web");
  assert.equal(libraryDestination(location), "starred");
  assert.equal(readLibraryFilters(location).view, "starred");
  assert.deepEqual(readLibraryFilters(location).tags, ["web"]);
  assert.equal(readLibraryFilters(url("/?view=starred")).view, "library");
});

test("saved searches resolve old and new paths and reject unrelated destinations", () => {
  assert.equal(
    savedSearchPath("/?view=queue&tag=web&page=3"),
    "/read-later?tag=web",
  );
  assert.equal(savedSearchPath("/starred?q=web&page=2"), "/starred?q=web");
  assert.equal(savedSearchPath("/trash?tag=web"), null);
  assert.equal(savedSearchPath("/feeds?q=web"), null);
  assert.equal(savedSearchPath("//elsewhere.test/read-later"), null);
});

test("saved readers return to filtered feeds, feed items and reading anchors", () => {
  const id = "10000000-0000-4000-8000-000000000001";
  for (const path of [
    "/feeds",
    "/feeds?folder=unfiled&view=read&page=3",
    `/feeds/reading?feed=${id}&listAt=123#item-${id}`,
    `/feeds/read/${id}?view=all&listAt=123&article=1&resume=1`,
    "/read-later?sort=oldest",
  ]) {
    assert.equal(
      readerReturn(url(readerUrl(id, path)).searchParams.get("from")),
      path,
    );
  }
  for (const path of [
    "//outside.example/feeds",
    "/feeds/manage",
    "/feeds/../logout",
    "/feeds/read/bad",
  ]) {
    assert.equal(readerReturn(path), "/library");
  }
  assert.equal(readerReturn("/feeds?/save&view=all#bad"), "/feeds?view=all");
});

test("infinite lists grow to three batches then move one batch in either direction", () => {
  let current = { page: 1, span: 1 };
  for (const [page, span] of [
    [1, 2],
    [1, 3],
    [2, 3],
    [3, 3],
  ]) {
    current = shiftListWindow(current.page, current.span, 1);
    assert.deepEqual(current, { page, span });
  }
  assert.deepEqual(shiftListWindow(3, 3, -1), { page: 2, span: 3 });
  assert.deepEqual(shiftListWindow(3, 1, -1), { page: 2, span: 2 });
  for (const value of ["0", "-1", "1.5", "4", "100000", "bad"]) {
    assert.equal(listSpan(new URLSearchParams({ span: value })), 1);
  }
});

test("reader links retain bounded windows, while saved searches start at the beginning", () => {
  const path = listWindowUrl("/read-later?tag=books&page=4", 3);
  assert.equal(libraryReturn(path), "/read-later?tag=books&page=4&span=3");
  assert.equal(savedSearchPath(path), "/read-later?tag=books");
  assert.equal(libraryReturn("/library?span=900"), "/library");
  assert.equal(
    readerReturn("/feeds?view=all&page=3&span=2"),
    "/feeds?view=all&page=3&span=2",
  );
  assert.equal(readerReturn("/feeds?span=400"), "/feeds");
  assert.equal(listWindowUrl("/library", 2), "/library?span=2");
});

test("bookmark views keep their collection through search and reader return", () => {
  const path = "/library?layout=bookmarks&collection=unfiled";
  assert.equal(libraryReturn(path + "&q=dogs"), path + "&q=dogs");
  assert.equal(
    libraryReturn("/read-later?layout=bookmarks&collection=unfiled"),
    "/read-later",
  );
  assert.equal(libraryReturn("/library?collection=unknown"), "/library");
  assert.equal(savedSearchPath("/library?layout=bookmarks"), null);
});

test("pinned pages survive reader return independently of recent saves", () => {
  const url =
    "/library?layout=bookmarks&pins=2&collection=unfiled&page=3&span=2";
  assert.equal(libraryReturn(url), url);
  assert.equal(
    savedSearchPath(url),
    "/library?layout=bookmarks&collection=unfiled",
  );
  assert.equal(libraryReturn("/library?pins=2"), "/library");
  const hidden = "/library?layout=bookmarks&older=0";
  assert.equal(libraryReturn(hidden), hidden);
  assert.equal(savedSearchPath(hidden), null);
  assert.equal(
    libraryReturn("/library?layout=bookmarks&older=1&page=2"),
    "/library?layout=bookmarks&page=2",
  );
  assert.equal(
    libraryReturn("/library?layout=bookmarks&pins=-1"),
    "/library?layout=bookmarks",
  );
});

test("the collection list collapses only when hiding three or more entries", () => {
  assert.deepEqual(
    [0, 8, 9, 10, 11, 14].map(hiddenCollectionCount),
    [0, 0, 0, 0, 3, 6],
  );
});

test("nested collection scope survives search, reader returns and explicit opt-out", () => {
  const id = "00000000-0000-4000-8000-000000000001";
  for (const tree of [true, false]) {
    const href = libraryUrl({
      layout: "bookmarks",
      collection: id,
      tree,
      query: "reference",
      page: 2,
    });
    assert.equal(libraryReturn(href), href);
    assert.equal(readLibraryFilters(url(href)).tree, tree);
    assert.equal(
      savedSearchPath(href),
      libraryUrl({
        layout: "bookmarks",
        collection: id,
        tree,
        query: "reference",
      }),
    );
  }
  assert.equal(libraryReturn("/library?tree=1"), "/library");
  assert.equal(
    libraryReturn("/library?collection=unfiled&tree=1"),
    "/library?collection=unfiled",
  );
});
