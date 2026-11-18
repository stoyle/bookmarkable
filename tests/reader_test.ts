import assert from "node:assert/strict";
import { readingOffset } from "../src/lib/reading-progress.ts";
import { preferredReaderStyle } from "../src/lib/reader-style.ts";

Deno.test("reader layout preference yields to an explicit link", () => {
  assert.equal(preferredReaderStyle(null, null), "original");
  assert.equal(preferredReaderStyle(null, "reader"), "reader");
  assert.equal(preferredReaderStyle("original", "reader"), "original");
  assert.equal(preferredReaderStyle("reader", "original"), "reader");
  assert.equal(preferredReaderStyle("unknown", "unknown"), "original");
});

Deno.test("a reading position must be a bounded whole pixel offset", () => {
  for (const invalid of [null, "", "0", 50, "120.1", Infinity, 10000001]) {
    assert.equal(readingOffset(invalid), null);
  }
  assert.equal(readingOffset("120"), 120);
  assert.equal(readingOffset(4200), 4200);
});
