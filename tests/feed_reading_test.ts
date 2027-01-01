import assert from "node:assert/strict";
import { test } from "node:test";
import {
  passedReadingItems,
  readingExcerpt,
  readingScrollRange,
  readingScrollState,
} from "../src/lib/feed-reading.ts";
import { get } from "svelte/store";
import { readingProgress } from "../src/lib/feed-reading-progress.ts";
import { feedReadingView } from "../src/lib/server/feed-reading-view.ts";

test("scrolling changes only the reading states allowed by the selected filter", () => {
  assert.equal(readingScrollState("read", true), null);
  assert.equal(readingScrollState("read", false), null);
  assert.equal(readingScrollState("all", true), true);
  assert.equal(readingScrollState("all", false), null);
  assert.equal(readingScrollState("unread", true), true);
  assert.equal(readingScrollState("unread", false), false);
});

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
  assert.deepEqual(readingScrollRange(items, 45, 200, 395), {
    start: 1,
    end: 3,
    read: true,
  });
  const beforeScroll = [-105, 185, 240, 995].map((bottom) => ({
    getBoundingClientRect: () => ({ bottom }),
  }));
  assert.deepEqual(readingScrollRange(beforeScroll, 45, 395, 200), {
    start: 1,
    end: 3,
    read: false,
  });
});

test("a stationary or bouncing viewport does not flip article reading state", () => {
  const items = [{ getBoundingClientRect: () => ({ bottom: 46 }) }];
  assert.equal(readingScrollRange(items, 45, 500, 500), null);
  assert.equal(readingScrollRange(items, 45, -20, 0), null);
  assert.equal(readingScrollRange(items, 45, 500, 501), null);
});

test("reading progress tracks scroll reversals while a write is pending", async () => {
  const item = { id: "first", read: false };
  const second = { id: "second", read: true };
  const writes: { ids: string[]; read: boolean }[] = [];
  const first = Promise.withResolvers<string[]>();
  const progress = readingProgress((ids, read) => {
    writes.push({ ids, read });
    return writes.length === 1 ? first.promise : Promise.resolve(ids);
  });
  progress.setRead([item, second], true);
  assert.equal(get(progress).unreadChange, -1);
  const saving = progress.save();
  progress.setRead([item, second], false);
  assert.equal(get(progress).unreadChange, 1);
  first.resolve([item.id]);
  await saving;
  assert.deepEqual(writes, [
    { ids: [item.id], read: true },
    { ids: [item.id, second.id], read: false },
  ]);
  assert.deepEqual(get(progress), { unreadChange: 1, failed: false });
});

test("a failed write can be retried and a missing item reverts its pending count", async () => {
  let attempts = 0;
  const progress = readingProgress((ids) => {
    if (++attempts === 1) return Promise.reject(new Error("Failed"));
    return Promise.resolve(ids.slice(0, 1));
  });
  progress.setRead(
    [
      { id: "first", read: false },
      {
        id: "missing",
        read: false,
      },
    ],
    true,
  );
  await progress.save();
  assert.deepEqual(get(progress), { unreadChange: -2, failed: true });
  await progress.save();
  assert.equal(attempts, 1);
  await progress.save(true);
  assert.equal(attempts, 2);
  assert.deepEqual(get(progress), { unreadChange: -1, failed: false });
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
  assert.equal(view.scope.status, "read");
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
    `/feeds?feed=${feed}&topic=News&view=read&date=today&tz=Europe%2FOslo`,
  );
});

test("finishing a queue waits for scrolling and saves the unread tail in batches", async () => {
  const items = Array.from({ length: 34 }, (_, i) => ({
    id: String(i),
    read: i === 1,
  }));
  const first = Promise.withResolvers<string[]>();
  const writes: string[][] = [];
  const progress = readingProgress(async (ids, read) => {
    assert.equal(read, true);
    writes.push(ids);
    if (writes.length === 1) return first.promise;
    return ids;
  });
  progress.setRead(items.slice(0, 1), true);
  void progress.save();
  const done = progress.finish(items);
  assert.deepEqual(writes, [["0"]]);
  first.resolve(["0"]);
  assert.equal(await done, true);
  assert.deepEqual(
    writes.map((batch) => batch.length),
    [1, 30, 2],
  );
  assert.deepEqual(
    writes.flat(),
    items.filter((item) => !item.read).map((item) => item.id),
  );
  assert.equal(get(progress).unreadChange, -33);
});

test("an unscrolled short queue can retry finishing after a failed save", async () => {
  let attempts = 0;
  const progress = readingProgress(async (ids) => {
    if (++attempts === 1) throw new Error("offline");
    return ids;
  });
  const items = [
    { id: "one", read: false },
    { id: "two", read: false },
  ];
  assert.equal(await progress.finish(items), false);
  assert.equal(await progress.finish(items), true);
  assert.deepEqual(get(progress), { unreadChange: -2, failed: false });
});
