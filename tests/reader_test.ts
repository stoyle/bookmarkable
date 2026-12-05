import { test } from "node:test";
/// <reference lib="dom" />
import assert from "node:assert/strict";
import {
  estimatedReadingMinutes,
  postReadingPosition,
  progressPercent,
  readingOffset,
  restoredOffset,
  scrolledToEnd,
} from "../src/lib/reading-progress.ts";
import { layoutForReaderMode } from "../src/lib/reader-style.ts";

test("reader mode determines the layout for feeds and bookmarks", () => {
  assert.equal(layoutForReaderMode("private"), "reader");
  assert.equal(layoutForReaderMode("proxied"), "original");
  assert.equal(layoutForReaderMode("direct"), "original");
});

test("a reading position must be a bounded whole pixel offset", () => {
  for (const invalid of [null, "", -1, "120.1", Infinity, 10000001]) {
    assert.equal(readingOffset(invalid), null);
  }
  assert.equal(readingOffset("0"), 0);
  assert.equal(readingOffset("120"), 120);
  assert.equal(readingOffset(4200), 4200);
});

test("progress is sent immediately and allows refreshing the queue after navigation", async () => {
  const navigation = Promise.withResolvers<void>();
  const posted = Promise.withResolvers<Response>();
  const events: string[] = [];
  const saved = postReadingPosition(
    {
      id: "article",
      from: "/read-later?sort=oldest",
      version: 1,
      layout: "reader",
      offset: 300,
      extent: 800,
      observedAt: 123,
    },
    navigation.promise,
    (url, options) => {
      events.push("post");
      assert.equal(url, "/read/article/progress");
      assert.equal(options?.keepalive, true);
      assert.equal(
        String(options?.body),
        "from=%2Fread-later%3Fsort%3Doldest&version=1&layout=reader&offset=300&extent=800&observedAt=123",
      );
      return posted.promise;
    },
  ).then((ok) => {
    if (ok) events.push("refresh");
  });
  posted.resolve(new Response(null, { status: 204 }));
  await Promise.resolve();
  await Promise.resolve();
  assert.deepEqual(events, ["post"]);
  navigation.resolve();
  await saved;
  assert.deepEqual(events, ["post", "refresh"]);
});

test("completion requires moving downward to the end of a scrollable page", () => {
  assert.equal(scrolledToEnd(0, 0, 700, 700), false);
  assert.equal(scrolledToEnd(800, 800, 700, 1500), false);
  assert.equal(scrolledToEnd(800, 799, 700, 1500), false);
  assert.equal(scrolledToEnd(40, 60, 700, 1500), false);
  assert.equal(scrolledToEnd(760, 797, 700, 1500), true);
});

test("reading progress adapts to a materially different viewport", () => {
  assert.equal(restoredOffset({ offset: 350, extent: null }, 800), 350);
  assert.equal(restoredOffset({ offset: 350, extent: 1000 }, 1080), 350);
  assert.equal(restoredOffset({ offset: 350, extent: 1000 }, 2000), 700);
  assert.equal(restoredOffset({ offset: 350, extent: 1000 }, 0), 0);
  assert.equal(progressPercent(630, 1000), 63);
  assert.equal(progressPercent(0, 0), 0);
  assert.equal(estimatedReadingMinutes("one word ".repeat(116)), 2);
});
