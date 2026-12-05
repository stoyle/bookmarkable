import { test } from "node:test";
import assert from "node:assert/strict";
import {
  feedDates,
  feedStatuses,
  nextFeedFilter,
  readFeedFilters,
  setFeedFilters,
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
