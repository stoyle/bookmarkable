import { test } from "node:test";
import assert from "node:assert/strict";
import { suggestTags } from "../src/lib/tag-suggestions.ts";

test("tag suggestions prioritize prefixes and skip tags entered elsewhere", () => {
  const tags = ["architecture", "database", "data science", "metadata", "rust"];
  const selected = ["rust", "database"];
  assert.deepEqual(suggestTags(tags, "DA", selected), [
    "data science",
    "metadata",
  ]);
  assert.deepEqual(suggestTags(tags, "rust", []), []);
  assert.deepEqual(suggestTags(tags, " ", selected), []);
});
