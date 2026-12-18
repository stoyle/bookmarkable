import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { readerSwipe } from "../src/lib/reader-swipe.ts";

function fixture(hasPrevious = true) {
  const { window } = new JSDOM(
    '<main><p>Reader text</p><a href="/elsewhere">Link</a><div style="overflow-x:auto">Wide content</div></main>',
  );
  const document = window.document;
  Object.defineProperty(document.documentElement, "clientWidth", {
    value: 390,
  });
  const main = document.querySelector("main")!;
  const paragraph = main.querySelector("p")!;
  const wide = main.querySelector("div")!;
  Object.defineProperty(wide, "scrollWidth", { value: 500 });
  Object.defineProperty(wide, "clientWidth", { value: 250 });
  const actions: string[] = [];
  const action = readerSwipe(main, (direction) => {
    actions.push(direction);
    return direction === "next" || hasPrevious;
  });

  const finger = (clientX: number, clientY = 150, identifier = 1) => ({
    clientX,
    clientY,
    identifier,
  });
  function fire(
    target: Element,
    type: string,
    touches: ReturnType<typeof finger>[],
    changedTouches = touches,
    timeStamp = 100,
  ) {
    const event = new window.Event(type, { bubbles: true, cancelable: true });
    Object.assign(event, { touches, changedTouches });
    Object.defineProperty(event, "timeStamp", { value: timeStamp });
    target.dispatchEvent(event);
    return event;
  }

  return { window, paragraph, main, actions, action, finger, fire };
}

test("a deliberate short horizontal swipe invokes Next or Previous once", () => {
  const { window, paragraph, actions, action, finger, fire } = fixture();
  try {
    fire(paragraph, "touchstart", [finger(250)]);
    const left = fire(paragraph, "touchmove", [finger(230, 158)]);
    assert.ok(left.defaultPrevented);
    assert.deepEqual(actions, []);
    const next = fire(paragraph, "touchend", [], [finger(210, 172)], 640);
    fire(paragraph, "touchend", [], [finger(210, 172)]);
    assert.ok(next.defaultPrevented);

    fire(paragraph, "touchstart", [finger(110)]);
    const right = fire(paragraph, "touchmove", [finger(130, 158)]);
    assert.ok(right.defaultPrevented);
    const previous = fire(paragraph, "touchend", [], [finger(150, 172)], 640);
    assert.ok(previous.defaultPrevented);
    assert.deepEqual(actions, ["next", "previous"]);

    action.destroy();
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchend", [], [finger(110)]);
    assert.deepEqual(actions, ["next", "previous"]);
  } finally {
    window.close();
  }
});

test("a swipe past the first article does not navigate", () => {
  const { window, paragraph, actions, finger, fire } = fixture(false);
  try {
    fire(paragraph, "touchstart", [finger(110)]);
    const previous = fire(paragraph, "touchend", [], [finger(210)]);
    assert.equal(previous.defaultPrevented, false);
    assert.deepEqual(actions, ["previous"]);
  } finally {
    window.close();
  }
});

test("residual scrolling does not veto a new deliberate horizontal swipe", () => {
  const { window, paragraph, actions, finger, fire } = fixture();
  let offset = 10;
  Object.defineProperty(window, "scrollY", { get: () => offset });
  try {
    fire(paragraph, "touchstart", [finger(200)]);
    offset = 25;
    const drag = fire(paragraph, "touchmove", [finger(177, 153)]);
    assert.ok(drag.defaultPrevented);
    offset = 33;
    fire(paragraph, "touchend", [], [finger(155, 156)]);
    assert.deepEqual(actions, ["next"]);

    fire(paragraph, "touchstart", [finger(155)]);
    offset = 45;
    const scroll = fire(paragraph, "touchmove", [finger(161, 179)]);
    assert.equal(scroll.defaultPrevented, false);
    fire(paragraph, "touchend", [], [finger(205, 179)]);
    assert.deepEqual(actions, ["next"]);
  } finally {
    window.close();
  }
});

test("reader swipes yield to edges, scrolling, selection, links, and extra touches", () => {
  const { window, paragraph, main, actions, finger, fire } = fixture();
  try {
    for (
      const [target, x, end] of [
        [paragraph, 10, 160],
        [paragraph, 380, 220],
        [main.querySelector("a")!, 250, 100],
        [main.querySelector("div")!, 250, 100],
      ] as const
    ) {
      fire(target, "touchstart", [finger(x)]);
      fire(target, "touchend", [], [finger(end)]);
    }
    fire(paragraph, "touchstart", [finger(250)]);
    const scroll = fire(paragraph, "touchmove", [finger(245, 180)]);
    assert.equal(scroll.defaultPrevented, false);
    fire(paragraph, "touchend", [], [finger(100)]);
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchmove", [finger(210), finger(280, 150, 2)]);
    fire(paragraph, "touchend", [], [finger(100)]);
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchend", [], [finger(100)], 800);
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchcancel", []);
    fire(paragraph, "touchend", [], [finger(100)]);
    fire(paragraph, "touchstart", [finger(250)]);
    window.getSelection()?.selectAllChildren(paragraph);
    fire(paragraph, "touchend", [], [finger(100)]);
    fire(paragraph, "touchstart", [finger(250)]);
    window.getSelection()?.removeAllRanges();
    fire(paragraph, "touchend", [], [finger(100)]);
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchmove", [finger(230)]);
    fire(paragraph, "touchend", [], [finger(325)]);
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchend", [], [finger(211)]);
    fire(paragraph, "touchstart", [finger(250)]);
    fire(paragraph, "touchend", [], [finger(210, 182)]);
    fire(paragraph, "touchstart", [finger(250)]);
    Object.defineProperty(window, "scrollY", { value: 24 });
    fire(paragraph, "touchend", [], [finger(100)]);
    assert.deepEqual(actions, []);
  } finally {
    window.close();
  }
});

test("a rightward thumb arc previews immediately and commits on release", () => {
  const { window, main, paragraph, actions, finger, fire } = fixture();
  try {
    let cancelled = false;
    const animation = {
      currentTime: 0,
      pause() {},
      cancel() {
        cancelled = true;
      },
    };
    Object.assign(window, { matchMedia: () => ({ matches: true }) });
    Object.assign(main, { animate: () => animation });
    fire(paragraph, "touchstart", [finger(26)]);
    const move = fire(paragraph, "touchmove", [finger(36, 157)]);
    assert.ok(move.defaultPrevented);
    const initial = animation.currentTime;
    assert.ok(initial > 0);
    fire(paragraph, "touchmove", [finger(46, 160)]);
    assert.equal(animation.currentTime, initial * 2);
    fire(paragraph, "touchmove", [finger(136, 218)]);
    assert.equal(animation.currentTime, 160);
    assert.deepEqual(actions, []);
    fire(paragraph, "touchend", [], [finger(136, 218)], 850);
    assert.deepEqual(actions, ["previous"]);
    window.document.dispatchEvent(
      new window.Event("bookmarkable-reader-arrived"),
    );
    assert.ok(cancelled);
  } finally {
    window.close();
  }
});

test("short claimed swipes work in both directions", () => {
  const { window, paragraph, actions, finger, fire } = fixture();
  try {
    for (const dx of [34, -34]) {
      fire(paragraph, "touchstart", [finger(180)]);
      fire(paragraph, "touchmove", [finger(180 + dx)]);
      fire(paragraph, "touchend", [], [finger(180 + dx)]);
    }
    assert.deepEqual(actions, ["previous", "next"]);
  } finally {
    window.close();
  }
});
