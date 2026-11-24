import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  adjacentIndex,
  bookmarkTrashKey,
  moveBookmarkToTrash,
  shortcutKey,
} from "../src/lib/shortcuts.ts";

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

Deno.test("the trash shortcut submits the focused item's existing trash action once", () => {
  const { window } = new JSDOM(`
    <li id="focused"><details><summary>Manage</summary><form>
      <button name="action" value="trash">Move to Trash</button>
    </form></details></li>
    <li id="other"><form><button name="action" value="trash">Move to Trash</button></form></li>
    <li id="trashed"><form><button name="action" value="restore">Restore</button></form></li>
  `);
  try {
    const focused = window.document.querySelector("#focused");
    const submitted: string[] = [];
    window.document.addEventListener("submit", (event) => {
      event.preventDefault();
      if (event.target instanceof window.Element) {
        submitted.push(event.target.closest("li")!.id);
      }
    });
    assert.equal(
      shortcutKey(
        { ...event, key: bookmarkTrashKey, repeat: true },
        false,
        false,
      ),
      undefined,
    );
    let prepared = false;
    assert.equal(
      moveBookmarkToTrash(focused, () => {
        prepared = true;
      }),
      true,
    );
    assert.ok(prepared);
    focused!.querySelector<HTMLButtonElement>("button")!.disabled = true;
    assert.equal(moveBookmarkToTrash(focused), false);
    assert.equal(
      moveBookmarkToTrash(window.document.querySelector("#trashed")),
      false,
    );
    assert.deepEqual(submitted, ["focused"]);
  } finally {
    window.close();
  }
});
