import { test } from "node:test";
import assert from "node:assert/strict";

test("regression tests explicitly deny network access", () => {
  assert.equal(process.permission.has("net"), false);
});
