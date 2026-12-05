import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  mobileReaderToolbar,
  readerToolbarScroll,
} from "../src/lib/mobile-reader-toolbar.ts";

test("the mobile frame toolbar hides on downward scroll and returns on upward scroll", () => {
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

test("viewport expansion and short pages do not trap the mobile toolbar offscreen", () => {
  const update = readerToolbarScroll();
  assert.equal(update(70, 80, 60), false);
  assert.equal(update(900, 900, 60), false);
  assert.equal(update(850, 900, 60), false);
  assert.equal(update(880, 900, 60), true);
  assert.equal(update(840, 840, 60), true);
  assert.equal(update(0, 840, 60), false);
});

test("restoring a deep reading position presents the toolbar until the next downward scroll", () => {
  const update = readerToolbarScroll(450);
  assert.equal(update(450, 900, 60), false);
  assert.equal(update(465, 900, 60), false);
  assert.equal(update(480, 900, 60), true);
});

test("an open toolbar menu stays tappable during mobile scrolling without focus", () => {
  const dom = new JSDOM(
    "<header><details open><summary>Reader privacy</summary><button>Direct</button></details></header>",
  );
  const { window } = dom;
  const toolbar = window.document.querySelector("header")!;
  const menu = toolbar.querySelector("details")!;
  const mobile = new window.EventTarget();
  Object.defineProperty(mobile, "matches", { value: true });
  Object.defineProperty(window, "matchMedia", { value: () => mobile });
  Object.defineProperty(window.document.documentElement, "scrollHeight", {
    value: 1900,
  });
  Object.defineProperty(toolbar, "offsetHeight", { value: 60 });
  let scrollOffset = 0;
  Object.defineProperty(window, "scrollY", { get: () => scrollOffset });
  const action = mobileReaderToolbar(toolbar);
  function scrollTo(offset: number) {
    scrollOffset = offset;
    window.dispatchEvent(new window.Event("scroll"));
  }
  try {
    assert.equal(toolbar.matches(":focus-within"), false);
    scrollTo(100);
    assert.equal(toolbar.classList.contains("reader-chrome-hidden"), false);
    assert.equal(menu.open, true);
    menu.open = false;
    scrollTo(110);
    assert.equal(toolbar.classList.contains("reader-chrome-hidden"), false);
    scrollTo(130);
    assert.equal(toolbar.classList.contains("reader-chrome-hidden"), true);
  } finally {
    action.destroy();
    dom.window.close();
  }
});
