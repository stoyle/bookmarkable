import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { reorderDrag } from "../src/lib/reorder-drag.ts";

test("reorder handles move only on drop and account for scrolling, cancellation and cleanup", () => {
  const { window } = new JSDOM(
    `<ol>${"<li><span data-grip></span></li>".repeat(4)}</ol>`,
    { pretendToBeVisual: true },
  );
  const list = window.document.querySelector("ol");
  assert.ok(list);
  const rows = Array.from(list.querySelectorAll("li"));
  const grip = rows[0].querySelector("span");
  assert.ok(grip);
  for (const row of rows)
    row.getBoundingClientRect = () => new window.DOMRect(0, 0, 200, 50);
  let captured = false;
  list.setPointerCapture = () => {
    captured = true;
  };
  list.hasPointerCapture = () => captured;
  list.releasePointerCapture = () => {
    captured = false;
  };
  const moves: number[][] = [];
  const destroy = reorderDrag(list, (a, b) => moves.push([a, b]));
  function fire(target: Element, name: string, clientY = 0) {
    const event = new window.MouseEvent(name, { bubbles: true, clientY });
    Object.assign(event, { pointerId: 1, isPrimary: true });
    target.dispatchEvent(event);
  }
  fire(rows[0], "pointerdown");
  assert.equal(captured, false);
  fire(grip, "pointerdown");
  fire(list, "pointermove", 80);
  assert.equal(rows[2].style.transform, "translateY(-50px)");
  fire(list, "pointercancel");
  assert.equal(rows[2].style.transform, "");
  assert.equal(captured, false);
  fire(grip, "pointerdown");
  list.scrollTop = 50;
  fire(list, "pointerup", 100);
  assert.deepEqual(moves, [[0, 3]]);
  fire(grip, "pointerdown");
  fire(list, "pointermove", 100);
  destroy();
  assert.equal(captured, false);
  assert.ok(rows.every((row) => !row.style.transform));
  fire(list, "pointerup", 100);
  assert.equal(moves.length, 1);
  window.close();
});
