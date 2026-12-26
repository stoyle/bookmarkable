import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { listSwipe } from "../src/lib/list-swipe.ts";

function fixture() {
  const item = `<li class="swipe-item">
    <button data-swipe-action="state"></button><button data-swipe-action="trash"></button>
    <a data-item-id="1" class="bookmark-title" href="#article">Article</a>
    <button data-swipe-state></button>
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
    row
      .querySelector("[data-swipe-state]")!
      .addEventListener("click", () =>
        actions.push(
          (row.querySelector("[data-swipe-state]")!.getAttribute("value") ??
            "read") + i,
        ),
      );
    row
      .querySelector("[value=trash]")!
      .addEventListener("click", () => actions.push("trash" + i));
  });
  const swipe = listSwipe(list, true);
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

test("queue swipes reveal one action and require a separate tap on the correct bookmark", () => {
  const { window, rows, actions, drag, fire, tap } = fixture();
  try {
    const title = rows[0].querySelector("a")!;
    drag(title, -130);
    assert.equal(rows[0].dataset.reveal, "state");
    assert.ok(fire(title, "click").defaultPrevented);
    assert.deepEqual(actions, []);
    tap(rows[0].querySelector("[data-swipe-action=state]")!);
    assert.deepEqual(actions, ["read0"]);
    assert.equal(rows[0].dataset.reveal, undefined);
    drag(rows[1], 65);
    assert.equal(rows[1].dataset.reveal, "trash");
    assert.deepEqual(actions, ["read0"]);
    tap(rows[1].querySelector("[data-swipe-action=trash]")!);
    assert.deepEqual(actions, ["read0", "trash1"]);
  } finally {
    window.close();
  }
});

test("queue ignores scrolling, edges, controls, cancellation, selection mode and desktop", () => {
  const {
    window,
    rows: [row],
    actions,
    swipe,
    drag,
    fire,
    media,
  } = fixture();
  try {
    drag(row, 60, 85);
    drag(row, 24);
    drag(row, 90, 0, 15);
    drag(row.querySelector("[data-swipe-state]")!, 70);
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
    assert.equal(row.dataset.reveal, "trash");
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

test("queue dismisses on tap, reverse swipe, Escape, changing rows or teardown", () => {
  const {
    window,
    rows: [one, two],
    actions,
    swipe,
    drag,
    tap,
  } = fixture();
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
    assert.equal(two.dataset.reveal, "trash");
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

test("library offers Read later only for a read bookmark and keeps Trash on the right swipe", () => {
  const {
    window,
    rows: [read, queued],
    drag,
    tap,
    actions,
  } = fixture();
  try {
    queued.querySelector("[data-swipe-action=state]")!.remove();
    read.querySelector("[data-swipe-state]")!.setAttribute("value", "unread");
    drag(read, -65);
    assert.equal(read.dataset.reveal, "state");
    assert.deepEqual(actions, []);
    tap(read.querySelector("[data-swipe-action=state]")!);
    assert.deepEqual(actions, ["unread0"]);
    drag(queued, -80);
    assert.equal(queued.dataset.reveal, undefined);
    drag(queued, 75);
    assert.equal(queued.dataset.reveal, "trash");
  } finally {
    window.close();
  }
});

test("feed swipes mark read once on release and never open a menu or navigate", () => {
  const {
    window,
    rows: [row],
    drag,
    fire,
    actions,
  } = fixture();
  try {
    row.dataset.swipeImmediate = "";
    row.querySelector("[data-swipe-action=trash]")!.remove();
    const title = row.querySelector("a")!;
    drag(title, 100);
    drag(title, -40);
    drag(title, -90, 110);
    assert.deepEqual(actions, []);
    fire(title, "pointerdown");
    fire(title, "pointermove", 50);
    assert.deepEqual(actions, []);
    fire(title, "pointerup", 50);
    assert.equal(row.dataset.reveal, undefined);
    assert.ok(fire(title, "click").defaultPrevented);
    assert.deepEqual(actions, ["read0"]);
    row.classList.remove("swipe-item");
    drag(title, -95);
    assert.deepEqual(actions, ["read0"]);
  } finally {
    window.close();
  }
});
