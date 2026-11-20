import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  dismissibleBackdrop,
  dismissiblePopup,
} from "../src/lib/popup-dismissal.ts";

Deno.test("popup dismissal closes the focused submenu first and restores focus on Escape", () => {
  const { window } = new JSDOM(`
    <details id="parent" open><summary>Filters</summary>
      <details id="child" open><summary>Website</summary><input></details>
    </details>
    <button id="outside">Outside</button>
    <dialog>Modal</dialog>
  `);
  const { document } = window;
  const parent = document.querySelector<HTMLDetailsElement>("#parent")!;
  const child = document.querySelector<HTMLDetailsElement>("#child")!;
  const input = child.querySelector("input")!;
  const dialog = document.querySelector("dialog")!;
  const actions = [dismissiblePopup(parent), dismissiblePopup(child)];
  const escape = (target: Element) =>
    target.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
  try {
    dialog.setAttribute("open", "");
    assert.equal(escape(dialog), true);
    assert.equal(child.open, true);
    dialog.removeAttribute("open");
    input.focus();
    assert.equal(escape(input), false);
    assert.equal(child.open, false);
    assert.equal(parent.open, true);
    assert.equal(document.activeElement, child.querySelector("summary"));
    assert.equal(escape(document.activeElement!), false);
    assert.equal(parent.open, false);
    assert.equal(document.activeElement, parent.querySelector("summary"));
    assert.equal(escape(document.activeElement!), true);

    parent.open = true;
    child.open = true;
    const outside = document.querySelector<HTMLButtonElement>("#outside")!;
    outside.focus();
    assert.equal(
      outside.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
        }),
      ),
      true,
    );
    assert.equal(parent.open, false);
    assert.equal(child.open, false);
    assert.equal(document.activeElement, outside);
  } finally {
    for (const action of actions) action.destroy();
    window.close();
  }
});

Deno.test("a backdrop click closes a dialog only when dismissal is allowed", () => {
  const { window } = new JSDOM("<dialog open><input></dialog>");
  const dialog = window.document.querySelector("dialog")!;
  Object.defineProperty(dialog, "close", {
    value: () => dialog.removeAttribute("open"),
  });
  Object.defineProperty(dialog, "getBoundingClientRect", {
    value: () => new window.DOMRect(10, 10, 60, 60),
  });
  let pending = true;
  const action = dismissibleBackdrop(dialog, () => !pending);
  function click(from: number, to: number) {
    dialog.dispatchEvent(
      new window.PointerEvent("pointerdown", {
        clientX: from,
        clientY: from,
      }),
    );
    dialog.dispatchEvent(
      new window.MouseEvent("click", {
        clientX: to,
        clientY: to,
      }),
    );
  }
  try {
    click(5, 5);
    assert.equal(dialog.open, true);
    pending = false;
    click(20, 5);
    assert.equal(dialog.open, true);
    click(5, 5);
    assert.equal(dialog.open, false);
  } finally {
    action.destroy();
    window.close();
  }
});
