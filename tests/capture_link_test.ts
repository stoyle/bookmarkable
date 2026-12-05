import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { JSDOM } from "jsdom";
import {
  captureBookmarklet,
  captureFragment,
  shareCapturePrefix,
} from "../src/lib/capture-link.ts";
import { bookmarkDevice } from "../src/lib/server/bookmarks.ts";

test("bookmark device records only a recognized desktop or mobile category", () => {
  assert.equal(
    bookmarkDevice(new Headers({ "user-agent": "Mozilla/5.0 (Macintosh)" })),
    "desktop",
  );
  assert.equal(
    bookmarkDevice(new Headers({ "user-agent": "Mozilla/5.0 (iPhone)" })),
    "mobile",
  );
  assert.equal(
    bookmarkDevice(new Headers({ "sec-ch-ua-mobile": "?1" })),
    "mobile",
  );
  assert.equal(bookmarkDevice(new Headers()), null);
});

test("iPhone capture keeps the full URL", () => {
  const url = "https://example.org/story?q=a%26b&lang=nb#two+two";
  const handoff = new URL(
    shareCapturePrefix("https://bookmarks.example.org") +
      encodeURIComponent(url),
  );
  assert.equal(handoff.pathname, "/capture");
  assert.equal(handoff.search, "");
  const capture = captureFragment(handoff.hash);
  assert.equal(capture.sameTab, false);
  assert.equal(capture.input.data?.url, url);
  assert.equal(capture.input.data?.via, "iphone");
  assert.equal(captureFragment("#share=%").input.success, false);
  assert.equal(
    captureFragment("#share=javascript%3Aalert%281%29").input.success,
    false,
  );
});

test("the bookmarklet follows a new-tab capture link with the selected passage", () => {
  const origin = "https://bookmarks.example.org";
  const input = {
    url: "https://example.org/story?a=1&b=2#heading",
    title: "Story",
    quote: "A & B + C",
  };
  const { window } = new JSDOM("<title>Story</title><p>A &amp; B + C</p>", {
    url: input.url,
  });
  try {
    const { document, location } = window;
    window.getSelection()!.selectAllChildren(document.querySelector("p")!);
    const links: HTMLAnchorElement[] = [];
    document.addEventListener("click", (event) => {
      event.preventDefault();
      if (event.target instanceof window.HTMLAnchorElement) {
        links.push(event.target);
      }
    });

    const bookmark = new URL(captureBookmarklet(origin, "new-tab"));
    assert.equal(bookmark.hash, "");
    assert.equal(bookmark.search, "");
    const result = runInNewContext(
      decodeURIComponent(bookmark.pathname),
      {
        window,
        document,
        location,
        URLSearchParams,
      },
    );
    assert.equal(result, undefined);
    assert.equal(links.length, 1);
    const [link] = links;
    assert.equal(link.target, "_blank");
    assert.equal(link.relList.contains("noopener"), true);
    assert.equal(link.relList.contains("noreferrer"), true);
    assert.equal(link.isConnected, false);
    const destination = new URL(link.href);
    assert.equal(destination.origin, origin);
    assert.equal(destination.pathname, "/capture");
    assert.equal(destination.search, "");
    assert.deepEqual(captureFragment(destination.hash), {
      sameTab: false,
      input: { success: true, data: input },
    });
  } finally {
    window.close();
  }
});

test("the default bookmarklet opens the capture popup and retains the original URL and quote", () => {
  const origin = "https://bookmarks.example.org";
  const input = {
    url: "https://example.org/story?q=one%26two#section",
    title: "Story",
    quote: "A & B + C",
  };
  const calls: string[][] = [];
  const bookmark = new URL(captureBookmarklet(origin));
  assert.equal(bookmark.hash, "");
  assert.equal(bookmark.search, "");
  runInNewContext(decodeURIComponent(bookmark.pathname), {
    location: { href: input.url },
    document: { title: input.title },
    window: {
      getSelection: () => input.quote,
      open: (...args: string[]) => calls.push(args),
    },
    URLSearchParams,
  });
  assert.equal(calls.length, 1);
  const [href, name, features] = calls[0];
  assert.equal(name, "bookmarkable-capture");
  assert.equal(features, "popup,noopener,noreferrer,width=460,height=260");
  const destination = new URL(href);
  assert.equal(destination.origin, origin);
  assert.equal(destination.pathname, "/capture");
  assert.equal(destination.search, "");
  assert.deepEqual(captureFragment(destination.hash), {
    sameTab: false,
    input: { success: true, data: input },
  });
});

test("installed same-tab bookmarklets still request a return to the source page", () => {
  const capture = captureFragment(
    "#url=https%3A%2F%2Fexample.org%2F&sameTab=1",
  );
  assert.equal(capture.input.data?.url, "https://example.org/");
  assert.equal(capture.sameTab, true);
});
