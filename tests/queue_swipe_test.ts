import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { queueSwipe } from "../src/lib/queue-swipe.ts";

function fixture() {
  const item = `<li class="queue-item">
    <button data-swipe-action="read"></button><button data-swipe-action="trash"></button>
    <a class="bookmark-title" href="#article">Article</a>
    <button data-mark-read></button>
    <details><button name="action" value="trash"></button></details>
  </li>`;
  const { window } = new JSDOM(`<ul>${item}${item}</ul>`);
  const { document } = window;
  const media = Object.assign(new window.EventTarget(), { matches: true });
  Object.defineProperty(window, "matchMedia", { value: () => media });
  Object.defineProperty(document.documentElement, "clientWidth", {
    value: 390,
  });
  const list = document.querySelector("ul")!;
  const rows = [...list.querySelectorAll("li")];
  const actions: string[] = [];
  rows.forEach((row, i) => {
    row.setPointerCapture = () => {};
    row.querySelector("[data-mark-read]")!.addEventListener(
      "click",
      () => actions.push("read" + i),
    );
    row.querySelector("[value=trash]")!.addEventListener(
      "click",
      () => actions.push("trash" + i),
    );
  });
  const swipe = queueSwipe(list, true);
  function fire(target: Element, type: string, clientX = 160, clientY = 80) {
    const event = new window.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      clientX,
      clientY,
      detail: 1,
    });
    Object.assign(event, { pointerId: 1, isPrimary: true });
    target.dispatchEvent(event);
    return event;
  }
  function drag(target: Element, dx: number, dy = 0, x = 160) {
    fire(target, "pointerdown", x);
    fire(target, "pointermove", x + dx, 80 + dy);
    fire(target, "pointerup", x + dx, 80 + dy);
  }
  function tap(target: Element) {
    fire(target, "pointerdown");
    fire(target, "pointerup");
    return fire(target, "click");
  }
  return { window, media, rows, actions, swipe, fire, drag, tap };
}

Deno.test("queue swipes reveal one action and require a separate tap on the correct bookmark", () => {
  const { window, rows, actions, drag, fire, tap } = fixture();
  try {
    const title = rows[0].querySelector("a")!;
    drag(title, 130);
    assert.equal(rows[0].dataset.reveal, "read");
    assert.ok(fire(title, "click").defaultPrevented);
    assert.deepEqual(actions, []);
    tap(rows[0].querySelector("[data-swipe-action=read]")!);
    assert.deepEqual(actions, ["read0"]);
    assert.equal(rows[0].dataset.reveal, undefined);
    drag(rows[1], -65);
    assert.equal(rows[1].dataset.reveal, "trash");
    assert.deepEqual(actions, ["read0"]);
    tap(rows[1].querySelector("[data-swipe-action=trash]")!);
    assert.deepEqual(actions, ["read0", "trash1"]);
  } finally {
    window.close();
  }
});

Deno.test("queue ignores scrolling, edges, controls, cancellation, selection mode and desktop", () => {
  const { window, rows: [row], actions, swipe, drag, fire, media } = fixture();
  try {
    drag(row, 60, 85);
    drag(row, 24);
    drag(row, 90, 0, 15);
    drag(row.querySelector("[data-mark-read]")!, 70);
    fire(row, "pointerdown");
    fire(row, "pointermove", 235);
    fire(row, "pointercancel");
    assert.equal(row.style.getPropertyValue("--drag"), "");
    assert.equal(row.dataset.reveal, undefined);
    assert.equal(row.parentElement!.dataset.sveltekitPreloadData, "false");
    swipe.update(false);
    assert.equal(row.parentElement!.dataset.sveltekitPreloadData, undefined);
    drag(row, 70);
    assert.equal(row.dataset.reveal, undefined);
    swipe.update(true);
    drag(row, 70);
    assert.equal(row.dataset.reveal, "read");
    media.matches = false;
    media.dispatchEvent(new window.Event("change"));
    assert.equal(row.parentElement!.dataset.sveltekitPreloadData, undefined);
    drag(row, 70);
    assert.equal(row.dataset.reveal, undefined);
    assert.deepEqual(actions, []);
  } finally {
    window.close();
  }
});

Deno.test("queue dismisses on tap, reverse swipe, Escape, changing rows or teardown", () => {
  const { window, rows: [one, two], actions, swipe, drag, tap } = fixture();
  try {
    drag(one, -50);
    assert.ok(tap(one.querySelector("a")!).defaultPrevented);
    assert.equal(one.dataset.reveal, undefined);
    drag(one, 60);
    drag(one, -70);
    assert.equal(one.dataset.reveal, undefined);
    drag(one, -60);
    drag(two, 50);
    assert.equal(one.dataset.reveal, undefined);
    assert.equal(two.dataset.reveal, "read");
    window.document.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "Escape" }),
    );
    assert.equal(two.dataset.reveal, undefined);
    drag(two, -60);
    swipe.destroy();
    drag(one, 60);
    assert.equal(two.dataset.reveal, undefined);
    assert.equal(one.dataset.reveal, undefined);
    assert.deepEqual(actions, []);
  } finally {
    window.close();
  }
});
