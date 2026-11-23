import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { JSDOM } from "jsdom";
import {
  captureBookmarklet,
  captureFragment,
  shareCapturePrefix,
} from "../src/lib/capture-link.ts";

Deno.test("iPhone capture keeps the full URL and requires confirmation", () => {
  const url = "https://example.org/story?q=a%26b&lang=nb#two+two";
  const handoff = new URL(
    shareCapturePrefix("https://bookmarks.example.org") +
      encodeURIComponent(url),
  );
  assert.equal(handoff.pathname, "/capture");
  assert.equal(handoff.search, "");
  const capture = captureFragment(handoff.hash);
  assert.equal(capture.shared, true);
  assert.equal(capture.sameTab, false);
  assert.equal(capture.input.data?.url, url);
  assert.equal(captureFragment("#share=%").input.success, false);
  assert.equal(
    captureFragment("#share=javascript%3Aalert%281%29").input.success,
    false,
  );
});

Deno.test("the bookmarklet follows a new-tab capture link with the selected passage", () => {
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

    const bookmark = new URL(captureBookmarklet(origin));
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
      shared: false,
      sameTab: false,
      input: { success: true, data: input },
    });
  } finally {
    window.close();
  }
});

Deno.test("the same-tab bookmarklet navigates directly and retains the original URL and quote", () => {
  const origin = "https://bookmarks.example.org";
  const input = {
    url: "https://example.org/story?q=one%26two#section",
    title: "Story",
    quote: "A & B + C",
  };
  let destination: URL | undefined;
  const bookmark = new URL(captureBookmarklet(origin, "same-tab"));
  assert.equal(bookmark.hash, "");
  assert.equal(bookmark.search, "");
  runInNewContext(decodeURIComponent(bookmark.pathname), {
    location: {
      href: input.url,
      assign: (url: string) => destination = new URL(url),
    },
    document: { title: input.title },
    window: { getSelection: () => input.quote },
    URLSearchParams,
  });
  assert.ok(destination);
  assert.equal(destination.origin, origin);
  assert.equal(destination.pathname, "/capture");
  assert.equal(destination.search, "");
  assert.deepEqual(captureFragment(destination.hash), {
    shared: false,
    sameTab: true,
    input: { success: true, data: input },
  });
});
