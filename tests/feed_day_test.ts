import { test } from "node:test";
import assert from "node:assert/strict";
import { feedDay } from "../src/lib/server/feed-day.ts";

test("feed day starts and ends at local midnight across daylight saving changes", () => {
  const spring = feedDay(
    "Europe/Oslo",
    Temporal.Instant.from("2026-03-29T09:00:00Z"),
  );
  assert.equal(spring.start.toISOString(), "2026-03-28T23:00:00.000Z");
  assert.equal(spring.end.toISOString(), "2026-03-29T22:00:00.000Z");
  const fall = feedDay(
    "Europe/Oslo",
    Temporal.Instant.from("2026-10-25T09:00:00Z"),
  );
  assert.equal(fall.start.toISOString(), "2026-10-24T22:00:00.000Z");
  assert.equal(fall.end.toISOString(), "2026-10-25T23:00:00.000Z");
});

test("invalid or absent feed time zones use UTC", () => {
  const now = Temporal.Instant.from("2026-11-21T23:30:00Z");
  assert.deepEqual(feedDay("Not/A_Zone", now), feedDay(null, now));
  assert.equal(
    feedDay(null, now).start.toISOString(),
    "2026-11-21T00:00:00.000Z",
  );
  assert.equal(
    feedDay("Europe/Oslo", now).start.toISOString(),
    "2026-11-21T23:00:00.000Z",
  );
});
