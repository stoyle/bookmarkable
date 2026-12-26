import { test } from "node:test";
import assert from "node:assert/strict";
import { libraryExportBody } from "../src/lib/server/library-export.ts";
import { requestSlots } from "../src/lib/server/request-slots.ts";

test("request slots cap per-account and total concurrency", () => {
  const start = requestSlots(2);
  const release = start("one")!;
  assert.equal(start("one"), null);
  assert.ok(start("two"));
  assert.equal(start("three"), null);
  release();
  assert.ok(start("one"));
  release();
  assert.equal(start("one"), null);
});

test("export abort closes its iterator and releases the slot with a stalled reader", async () => {
  const abort = new AbortController();
  let closeIterator!: () => void;
  const closed = new Promise<void>((resolve) => (closeIterator = resolve));
  let releaseSlot!: () => void;
  const released = new Promise<void>((resolve) => (releaseSlot = resolve));
  async function* chunks() {
    try {
      yield "first";
      yield "second";
    } finally {
      closeIterator();
    }
  }
  const reader = libraryExportBody(
    "account",
    abort.signal,
    releaseSlot,
    chunks(),
  ).getReader();
  assert.equal(new TextDecoder().decode((await reader.read()).value), "first");
  abort.abort();
  await assert.rejects(reader.read(), { name: "AbortError" });
  await Promise.all([closed, released]);
});
