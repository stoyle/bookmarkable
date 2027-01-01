import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { render } from "svelte/server";
import { loadComponent } from "./svelte-component.ts";
import {
  feedDates,
  feedFilterQuery,
  feedStatuses,
  readFeedFilters,
  setFeedFilters,
  unreadDestinations,
} from "../src/lib/feed-view.ts";
import {
  feedBadgeScope,
  savedFeedFilters,
} from "../src/lib/server/feed-preferences.ts";
import { feedDateRange } from "../src/lib/server/feed-day.ts";

test("feed links default to unread and keep old Today links working", () => {
  assert.deepEqual(readFeedFilters(new URLSearchParams()), {
    status: "unread",
    date: "any",
  });
  assert.deepEqual(readFeedFilters(new URLSearchParams("view=today")), {
    status: "all",
    date: "today",
  });
});

test("reading status and date filters round-trip independently", () => {
  const query = new URLSearchParams({ feed: "subscription" });
  for (const status of feedStatuses) {
    for (const date of feedDates) {
      setFeedFilters(query, status, date);
      assert.deepEqual(readFeedFilters(query), { status, date });
      assert.equal(query.get("feed"), "subscription");
    }
  }
});

test("Before today ends at the same local midnight where New today begins", () => {
  const now = Temporal.Instant.from("2026-11-22T23:10:00Z");
  const today = feedDateRange("today", "Europe/Oslo", now);
  const earlier = feedDateRange("earlier", "Europe/Oslo", now);
  assert.equal(today?.start?.toISOString(), "2026-11-22T23:00:00.000Z");
  assert.deepEqual(earlier, {
    zone: today?.zone,
    start: null,
    end: today?.start,
  });
  assert.equal(feedDateRange("any", "Europe/Oslo", now), undefined);
});

test("saved feed filters keep the local day and ignore temporary or invalid selections", () => {
  const query = feedFilterQuery({
    status: "read",
    date: "today",
    timeZone: "Europe/Oslo",
  });
  assert.equal(query, "view=read&date=today&tz=Europe%2FOslo");
  assert.equal(
    savedFeedFilters(query + "&page=2&hidden=1&feed=x&topic=News"),
    query,
  );
  assert.equal(savedFeedFilters("view=invalid&date=invalid&tz=UTC"), "");
  assert.equal(savedFeedFilters("folder=invalid"), "");
});

test("returning to Feeds restores a single picker choice with the filters", () => {
  const id = "777509c6-1dc6-428c-a0f5-3a388b0ed22a";
  for (const scope of [`feed=${id}`, `folder=${id}`, "folder=unfiled"]) {
    const selection = new URLSearchParams(scope);
    const query = feedFilterQuery({
      feed: selection.get("feed"),
      folder: selection.get("folder"),
      status: "read",
      date: "today",
      timeZone: "Europe/Oslo",
    });
    assert.equal(query, `${scope}&view=read&date=today&tz=Europe%2FOslo`);
    assert.equal(
      savedFeedFilters(query + "&topic=News&page=2&hidden=1"),
      query,
    );
  }
  assert.equal(savedFeedFilters(`feed=${id}&folder=unfiled`), `feed=${id}`);
});

test("the badge follows the displayed selection, then the device selection away from Feeds", () => {
  const id = "777509c6-1dc6-428c-a0f5-3a388b0ed22a";
  const saved = `folder=${id}&date=today&tz=Europe%2FOslo`;
  const scope = (path: string) =>
    feedBadgeScope(new URL(path, "https://example.org"), saved);
  for (const path of [
    "/library?folder=unfiled",
    "/feeds",
    "/feeds?hidden=1",
    "/feeds/manage",
  ]) {
    const result = scope(path);
    assert.equal(result.feed, null);
    assert.equal(result.folder, id);
    assert.equal(result.day?.zone, "Europe/Oslo");
  }
  assert.deepEqual(scope(`/feeds?feed=${id}&view=read&topic=News`), {
    feed: id,
    folder: null,
    day: undefined,
  });
  assert.deepEqual(scope("/feeds?view=unread"), {
    feed: null,
    folder: null,
    day: undefined,
  });
  assert.equal(scope("/feeds?folder=unfiled&date=earlier").day?.start, null);
  assert.equal(scope("/feeds?folder=unfiled").folder, "unfiled");
});

test("All feeds drops the picker selection and Reset clears the saved preference", () => {
  assert.equal(savedFeedFilters("folder=unfiled"), "folder=unfiled");
  assert.equal(
    feedFilterQuery({ feed: null, folder: null, status: "read", date: "any" }),
    "view=read",
  );
  assert.equal(
    feedFilterQuery({
      feed: null,
      folder: null,
      status: "unread",
      date: "any",
      timeZone: "Europe/Oslo",
    }),
    "",
  );
  assert.equal(savedFeedFilters(), "");
});

test("continue reading links skip the current selection and combine unread counts by folder", () => {
  const feeds = [
    { id: "a", title: "A", folder_id: "home", unread: 3, url: "" },
    { id: "b", title: "B", folder_id: "home", unread: 2, url: "" },
    { id: "c", title: "C", folder_id: "away", unread: 4, url: "" },
    { id: "d", title: "D", folder_id: "away", unread: 1, url: "" },
    { id: "e", title: "E", folder_id: null, unread: 0, url: "" },
  ];
  const folders = [
    { id: "home", name: "Home" },
    {
      id: "away",
      name: "Travel",
    },
  ];
  const travel = {
    label: "Travel",
    count: 5,
    href: "/feeds?date=today&folder=away",
  };
  assert.deepEqual(
    unreadDestinations(feeds, folders, {
      date: "today",
      feed: "a",
      folder: null,
    }),
    [{ label: "B", count: 2, href: "/feeds?date=today&feed=b" }, travel],
  );
  assert.deepEqual(
    unreadDestinations(feeds, folders, {
      date: "today",
      folder: "home",
      feed: null,
    }),
    [travel],
  );
});

test("unread destinations share one heading and keep each count in its link", async () => {
  const component = await loadComponent("ContinueFeeds.svelte", "server");
  const links = [
    { label: "Travel", count: 12, href: "/feeds?folder=travel" },
    { label: "Design", count: 3, href: "/feeds?folder=design" },
  ];
  const list = JSDOM.fragment(render(component, { props: { links } }).body);
  assert.equal(list.textContent?.match(/Continue reading/g)?.length, 1);
  assert.equal(list.querySelector("h2")?.textContent, "Continue reading");
  assert.deepEqual(
    [...list.querySelectorAll("a")].map((link) => [
      link.getAttribute("href"),
      link.textContent.trim().replace(/\s+/g, " "),
    ]),
    [
      ["/feeds?folder=travel", "Travel 12 unread"],
      ["/feeds?folder=design", "Design 3 unread"],
    ],
  );
  const queue = JSDOM.fragment(
    render(component, { props: { links, onclick: () => {} } }).body,
  );
  assert.equal(
    queue.querySelectorAll('[data-sveltekit-preload-data="off"] a').length,
    links.length,
  );
  assert.equal(list.querySelector("[data-sveltekit-preload-data]"), null);
  const empty = render(component, { props: { links: [] } });
  assert.equal(JSDOM.fragment(empty.body).querySelector("nav"), null);
});
