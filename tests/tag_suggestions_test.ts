import { test } from "node:test";
import assert from "node:assert/strict";
import { completeTag, suggestTags } from "../src/lib/tag-suggestions.ts";

test("tag suggestions prioritize prefixes and skip tags entered elsewhere", () => {
  const tags = ["architecture", "database", "data science", "metadata", "rust"];
  const value = "rust, DA, database";
  assert.deepEqual(suggestTags(tags, value, 8), ["data science", "metadata"]);
  assert.deepEqual(suggestTags(tags, "rust", 4), []);
  assert.deepEqual(suggestTags(tags, "rust, ", 6), []);
});

test("tag completion replaces the current token and keeps the other tags", () => {
  assert.deepEqual(completeTag("rust, da, web", 8, "database"), {
    value: "rust, database, web",
    cursor: 14,
  });
  assert.deepEqual(completeTag("rust, da", 8, "database"), {
    value: "rust, database, ",
    cursor: 16,
  });
});
