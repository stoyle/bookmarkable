import assert from "node:assert/strict";
import {
  estimatedReadingMinutes,
  progressPercent,
  readingOffset,
  restoredOffset,
  scrolledToEnd,
} from "../src/lib/reading-progress.ts";
import { layoutForReaderMode } from "../src/lib/reader-style.ts";

Deno.test("reader mode determines the layout for feeds and bookmarks", () => {
  assert.equal(layoutForReaderMode("private"), "reader");
  assert.equal(layoutForReaderMode("proxied"), "original");
  assert.equal(layoutForReaderMode("direct"), "original");
});

Deno.test("a reading position must be a bounded whole pixel offset", () => {
  for (const invalid of [null, "", -1, "120.1", Infinity, 10000001]) {
    assert.equal(readingOffset(invalid), null);
  }
  assert.equal(readingOffset("0"), 0);
  assert.equal(readingOffset("120"), 120);
  assert.equal(readingOffset(4200), 4200);
});

Deno.test("completion requires moving downward to the end of a scrollable page", () => {
  assert.equal(scrolledToEnd(0, 0, 700, 700), false);
  assert.equal(scrolledToEnd(800, 800, 700, 1500), false);
  assert.equal(scrolledToEnd(800, 799, 700, 1500), false);
  assert.equal(scrolledToEnd(40, 60, 700, 1500), false);
  assert.equal(scrolledToEnd(760, 797, 700, 1500), true);
});

Deno.test("reading progress adapts to a materially different viewport", () => {
  assert.equal(restoredOffset({ offset: 350, extent: null }, 800), 350);
  assert.equal(restoredOffset({ offset: 350, extent: 1000 }, 1080), 350);
  assert.equal(restoredOffset({ offset: 350, extent: 1000 }, 2000), 700);
  assert.equal(restoredOffset({ offset: 350, extent: 1000 }, 0), 0);
  assert.equal(progressPercent(630, 1000), 63);
  assert.equal(progressPercent(0, 0), 0);
  assert.equal(estimatedReadingMinutes("one word ".repeat(116)), 2);
});
