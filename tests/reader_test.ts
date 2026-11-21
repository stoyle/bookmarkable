import assert from "node:assert/strict";
import {
  estimatedReadingMinutes,
  progressPercent,
  readingOffset,
  restoredOffset,
  scrolledToEnd,
} from "../src/lib/reading-progress.ts";
import {
  feedReaderStyle,
  preferredReaderStyle,
} from "../src/lib/reader-style.ts";

Deno.test("reader layout preference yields to an explicit link", () => {
  assert.equal(preferredReaderStyle(null, null), "original");
  assert.equal(preferredReaderStyle(null, "reader"), "reader");
  assert.equal(preferredReaderStyle("original", "reader"), "original");
  assert.equal(preferredReaderStyle("reader", "original"), "reader");
  assert.equal(preferredReaderStyle("unknown", "unknown"), "original");
});

Deno.test("feed modes open publisher layout by default after leaving Private", () => {
  assert.equal(feedReaderStyle("original", "private"), "reader");
  for (const mode of ["proxied", "direct"] as const) {
    assert.equal(feedReaderStyle(null, mode), "original");
    assert.equal(feedReaderStyle("reader", mode), "reader");
  }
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
