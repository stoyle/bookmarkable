import assert from "node:assert/strict";
import { test } from "node:test";
import {
  passedReadingItems,
  readingExcerpt,
  readingScrollRange,
} from "../src/lib/feed-reading.ts";
import { feedReadingView } from "../src/lib/server/feed-reading-view.ts";

test("reading previews keep short posts and break long posts at a paragraph", () => {
  const short = "First paragraph.\n\nSecond paragraph.";
  assert.deepEqual(readingExcerpt(short), { text: short, clipped: false });
  const first = "Long opening paragraph. ".repeat(60).trimEnd();
  assert.deepEqual(readingExcerpt(`${first}\n\n${"More text. ".repeat(140)}`), {
    text: first,
    clipped: true,
  });
  const long = readingExcerpt("A single long paragraph ".repeat(160));
  assert.ok(long.clipped);
  assert.ok(long.text.length <= 2200);
  assert.ok(/(A|single|long|paragraph)$/.test(long.text));
});

test("a scroll can pass several cards while the next card stays unread", () => {
  const items = [-300, -10, 45, 800].map((bottom) => ({
    getBoundingClientRect: () => ({ bottom }),
  }));
  assert.equal(passedReadingItems(items, -150), 1);
  assert.equal(passedReadingItems(items, 44), 2);
  assert.equal(passedReadingItems(items, 45), 3);
  assert.equal(passedReadingItems(items, 1000), 4);
  assert.equal(passedReadingItems([], 45), 0);
  assert.deepEqual(readingScrollRange(items, 45, 195), {
    start: 1,
    end: 3,
    read: true,
  });
  const beforeScroll = [-105, 185, 240, 995].map((bottom) => ({
    getBoundingClientRect: () => ({ bottom }),
  }));
  assert.deepEqual(readingScrollRange(beforeScroll, 45, -195), {
    start: 1,
    end: 3,
    read: false,
  });
});

test("a reading session keeps its feed filters and fixes the day at entry", () => {
  const feed = "1e5fc8a7-0108-4710-a4e0-997a8cc66a4c";
  const now = Date.parse("2026-12-05T23:30:00Z");
  const url = new URL(
    `https://bookmarkable.example/feeds/reading?feed=${feed}&topic=News&date=today&tz=Europe%2FOslo&view=read&page=3`,
  );
  const view = feedReadingView(url, now);
  assert.equal(view.resumed, false);
  assert.equal(view.scope.feed, feed);
  assert.equal(view.scope.topic, "News");
  assert.equal(
    view.scope.day?.start?.toISOString(),
    "2026-12-05T23:00:00.000Z",
  );
  const resumed = feedReadingView(
    new URL(`?${view.context}`, url),
    now + 2 * 86400_000,
  );
  assert.equal(resumed.resumed, true);
  assert.deepEqual(resumed.scope, view.scope);
  assert.equal(
    resumed.back,
    `/feeds?feed=${feed}&topic=News&date=today&tz=Europe%2FOslo`,
  );
});
