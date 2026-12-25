import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { render } from "svelte/server";
import { loadComponent } from "./svelte-component.ts";
import {
  feedDates,
  feedFilterQuery,
  feedStatuses,
  nextFeedFilter,
  readFeedFilters,
  savedFeedFilters,
  setFeedFilters,
  unreadDestinations,
} from "../src/lib/feed-view.ts";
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

test("reading status and date filters cycle independently and round-trip", () => {
  const query = new URLSearchParams({ feed: "subscription" });
  for (const status of feedStatuses) {
    for (const date of feedDates) {
      setFeedFilters(query, status, date);
      assert.deepEqual(readFeedFilters(query), { status, date });
      assert.equal(query.get("feed"), "subscription");
    }
  }
  assert.deepEqual(
    feedStatuses.map((status) => nextFeedFilter(feedStatuses, status)),
    ["read", "all", "unread"],
  );
  assert.deepEqual(feedDates.map((date) => nextFeedFilter(feedDates, date)), [
    "today",
    "earlier",
    "any",
  ]);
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

test("saved feed filters retain status, date and local day, never a specific list", () => {
  const query = feedFilterQuery("read", "today", "Europe/Oslo");
  assert.equal(query, "view=read&date=today&tz=Europe%2FOslo");
  assert.equal(
    savedFeedFilters(query + "&page=2&hidden=1&feed=x&topic=News"),
    query,
  );
  assert.equal(savedFeedFilters("view=invalid&date=invalid&tz=UTC"), "");
  assert.equal(feedFilterQuery("unread", "any", "Europe/Oslo"), "");
});

test("continue reading links skip the current selection and combine unread counts by folder", () => {
  const feeds = [
    { id: "a", title: "A", folder_id: "home", unread: 3, url: "" },
    { id: "b", title: "B", folder_id: "home", unread: 2, url: "" },
    { id: "c", title: "C", folder_id: "away", unread: 4, url: "" },
    { id: "d", title: "D", folder_id: "away", unread: 1, url: "" },
    { id: "e", title: "E", folder_id: null, unread: 0, url: "" },
  ];
  const folders = [{ id: "home", name: "Home" }, {
    id: "away",
    name: "Travel",
  }];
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
    [
      { label: "B", count: 2, href: "/feeds?date=today&feed=b" },
      travel,
    ],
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
    [["/feeds?folder=travel", "Travel 12 unread"], [
      "/feeds?folder=design",
      "Design 3 unread",
    ]],
  );
  const empty = render(component, { props: { links: [] } });
  assert.equal(JSDOM.fragment(empty.body).querySelector("nav"), null);
});
