import assert from "node:assert/strict";
import { readerToolbarScroll } from "../src/lib/mobile-reader-toolbar.ts";

Deno.test("the mobile frame toolbar hides on downward scroll and returns on upward scroll", () => {
  const update = readerToolbarScroll();
  assert.equal(update(0, 900, 60), false);
  assert.equal(update(40, 900, 60), false);
  assert.equal(update(75, 900, 60), true);
  assert.equal(update(100, 840, 60), true);
  assert.equal(update(93, 840, 60), true);
  assert.equal(update(75, 840, 60), false);
  assert.equal(update(75, 900, 60), false);
  assert.equal(update(80, 900, 60), false);
});

Deno.test("viewport expansion and short pages do not trap the mobile toolbar offscreen", () => {
  const update = readerToolbarScroll();
  assert.equal(update(70, 80, 60), false);
  assert.equal(update(900, 900, 60), false);
  assert.equal(update(850, 900, 60), false);
  assert.equal(update(880, 900, 60), true);
  assert.equal(update(840, 840, 60), true);
  assert.equal(update(0, 840, 60), false);
});

Deno.test("restoring a deep reading position presents the toolbar until the next downward scroll", () => {
  const update = readerToolbarScroll(450);
  assert.equal(update(450, 900, 60), false);
  assert.equal(update(465, 900, 60), false);
  assert.equal(update(480, 900, 60), true);
});
