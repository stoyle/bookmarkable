import assert from "node:assert/strict";
import { adjacentIndex, shortcutKey } from "../src/lib/shortcuts.ts";

const event = {
  key: "n",
  altKey: false,
  ctrlKey: false,
  metaKey: false,
  shiftKey: false,
  defaultPrevented: false,
  isComposing: false,
  repeat: false,
};

Deno.test("shortcuts leave text entry, composition, modals, and browser chords alone", () => {
  assert.equal(shortcutKey(event, false, false), "n");
  assert.equal(shortcutKey(event, true, false), undefined);
  assert.equal(shortcutKey(event, false, true), undefined);
  assert.equal(
    shortcutKey({ ...event, isComposing: true }, false, false),
    undefined,
  );
  assert.equal(
    shortcutKey({ ...event, metaKey: true }, false, false),
    undefined,
  );
  assert.equal(
    shortcutKey({ ...event, key: "?", shiftKey: true }, false, false),
    "?",
  );
});

Deno.test("held keys can move through bookmarks without repeating commands", () => {
  assert.equal(
    shortcutKey({ ...event, repeat: true }, false, false),
    undefined,
  );
  assert.equal(
    shortcutKey({ ...event, key: "j", repeat: true }, false, false),
    "j",
  );
});

Deno.test("bookmark keyboard navigation stays within the current page", () => {
  assert.equal(adjacentIndex(-1, 0, 1), -1);
  assert.equal(adjacentIndex(-1, 3, 1), 0);
  assert.equal(adjacentIndex(-1, 3, -1), 2);
  assert.equal(adjacentIndex(0, 3, -1), 0);
  assert.equal(adjacentIndex(1, 3, 1), 2);
  assert.equal(adjacentIndex(2, 3, 1), 2);
});
