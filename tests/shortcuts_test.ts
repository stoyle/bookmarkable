import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  adjacentIndex,
  bookmarkTrashKey,
  focusListItem,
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

test("shortcuts leave text entry, composition, modals, and browser chords alone", () => {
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

test("held keys can move through bookmarks without repeating commands", () => {
  assert.equal(
    shortcutKey({ ...event, repeat: true }, false, false),
    undefined,
  );
  assert.equal(
    shortcutKey({ ...event, key: "j", repeat: true }, false, false),
    "j",
  );
});

test("bookmark keyboard navigation stays within the current page", () => {
  assert.equal(adjacentIndex(-1, 0, 1), -1);
  assert.equal(adjacentIndex(-1, 3, 1), 0);
  assert.equal(adjacentIndex(-1, 3, -1), 2);
  assert.equal(adjacentIndex(0, 3, -1), 0);
  assert.equal(adjacentIndex(1, 3, 1), 2);
  assert.equal(adjacentIndex(2, 3, 1), 2);
});

test("clicking row content focuses the item for shortcuts without taking over row controls", () => {
  const { window } = new JSDOM(`
    <ul>
      <li><a href="/one" data-item-id="one">One</a>
        <button type="button">Manage</button></li>
      <li><a href="/two" data-item-id="two">Two</a>
        <p>Excerpt</p><form><button name="action" value="trash">Move to Trash</button></form></li>
    </ul>
  `);
  try {
    const doc = window.document;
    const list = doc.querySelector("ul")!;
    const action = focusListItem(list);
    const first = doc.querySelector<HTMLAnchorElement>('[data-item-id="one"]')!;
    const second = doc.querySelector<HTMLAnchorElement>(
      '[data-item-id="two"]',
    )!;
    const excerpt = doc.querySelector("p")!;
    const control = doc.querySelector("button")!;
    let trashRequests = 0;
    list.addEventListener("submit", (event) => {
      event.preventDefault();
      assert.equal(event.target, second.parentElement!.querySelector("form"));
      trashRequests++;
    });

    first.focus();
    excerpt.dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, metaKey: true }),
    );
    assert.equal(doc.activeElement, first);
    excerpt.click();
    assert.equal(doc.activeElement, second);
    assert.equal(moveBookmarkToTrash(doc.activeElement.closest("li")), true);
    assert.equal(trashRequests, 1);

    control.focus();
    control.click();
    assert.equal(doc.activeElement, control);
    action.destroy();
    excerpt.click();
    assert.equal(doc.activeElement, control);
  } finally {
    window.close();
  }
});

test("the trash shortcut submits the focused item's existing trash action once", () => {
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
