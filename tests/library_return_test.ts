import assert from "node:assert/strict";
import { returnBookmark } from "../src/lib/library-return.ts";

Deno.test("returning to the library focuses the original bookmark if present", () => {
  assert.equal(returnBookmark("b", ["a", "b", "c"], ["c", "b", "a"]), "b");
});

Deno.test("returning after a bookmark leaves the list focuses the next available row", () => {
  assert.equal(returnBookmark("b", ["a", "b", "c", "d"], ["a", "d"]), "d");
  assert.equal(returnBookmark("c", ["a", "b", "c"], ["a", "b", "d"]), "d");
  assert.equal(returnBookmark("c", ["a", "b", "c"], ["a", "b"]), "b");
  assert.equal(returnBookmark("c", ["c"], []), undefined);
});
