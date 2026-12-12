import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { JSDOM } from "jsdom";
import { type Cookies, isRedirect } from "@sveltejs/kit";
import {
  assetModes,
  feedFrameReadyEvent,
  legacyPrivateReaderCookie,
  readerAssetsCookie,
  readerAssetShortcuts,
} from "../src/lib/reader-assets.ts";
import {
  allowDirectFeedAssets,
  allowOriginalAssets,
  appAssetPolicy,
  changeFeedReaderAssets,
  feedReaderAssets,
  preferredReaderAssets,
  preferredTrackerFiltering,
  restoreOriginalProxy,
  snapshotAssetPolicy,
  temporaryOriginalToken,
} from "../src/lib/server/reader-assets.ts";
import { layoutForReaderMode } from "../src/lib/reader-style.ts";
import {
  renderReaderImages,
  savedReaderImage,
} from "../src/lib/server/reader-images.ts";
import {
  feedReaderImage,
  registerFeedImages,
} from "../src/lib/server/feed-reader-images.ts";
import { renderProxiedReader } from "../src/lib/server/reader-document.ts";
import { domainPolicy } from "../src/lib/server/publisher-domains.ts";
import { proxyOriginalSnapshot } from "../src/lib/server/proxied-snapshot.ts";
import {
  attachFeedFrameShortcuts,
  attachReaderFrameTracking,
} from "../src/lib/server/reader-frame.ts";
import { readerFrameSwipeEvent } from "../src/lib/reader-swipe.ts";
import {
  cachePublisherAsset,
  publisherCache,
  publisherRasterResponse,
} from "../src/lib/server/publisher-cache.ts";

test("both Original reader frames forward horizontal swipes to the app", () => {
  const origin = "https://bookmarkable.test";
  const html =
    '<html><body><p>Article text</p><a href="/related">Related</a></body></html>';
  for (const attach of [attachReaderFrameTracking, attachFeedFrameShortcuts]) {
    const { window } = new JSDOM(attach(html, origin, "test"), {
      runScripts: "outside-only",
    });
    try {
      const doc = window.document;
      const messages: string[] = [];
      Object.defineProperty(doc.documentElement, "clientWidth", { value: 390 });
      Object.defineProperty(window, "ResizeObserver", {
        value: class {
          observe() {}
        },
      });
      Object.defineProperty(window, "parent", {
        value: {
          postMessage(
            { type, direction }: { type: string; direction: string },
            target: string,
          ) {
            assert.equal(target, origin);
            if (type === readerFrameSwipeEvent) messages.push(direction);
          },
        },
      });
      const script = doc.querySelector("script")!;
      assert.equal(script.nonce, "test");
      window.eval(script.textContent);

      const swipe = (target: Element, x: number, endX: number, endY = 150) => {
        const start = new window.Event("touchstart", { bubbles: true });
        const move = new window.Event("touchmove", {
          bubbles: true,
          cancelable: true,
        });
        const end = new window.Event("touchend", {
          bubbles: true,
          cancelable: true,
        });
        Object.assign(start, {
          touches: [{ clientX: x, clientY: 150, identifier: 1 }],
        });
        Object.assign(move, {
          touches: [{
            clientX: x + (endX - x) / 2,
            clientY: 150 + (endY - 150) / 2,
            identifier: 1,
          }],
        });
        Object.assign(end, {
          touches: [],
          changedTouches: [{ clientX: endX, clientY: endY, identifier: 1 }],
        });
        target.dispatchEvent(start);
        target.dispatchEvent(move);
        target.dispatchEvent(end);
        return [move.defaultPrevented, end.defaultPrevented];
      };

      const paragraph = doc.querySelector("p")!;
      assert.deepEqual(swipe(paragraph, 250, 210), [true, true]);
      assert.deepEqual(swipe(paragraph, 110, 150), [true, true]);
      assert.deepEqual(swipe(paragraph, 250, 240, 300), [false, false]);
      assert.deepEqual(swipe(paragraph, 5, 250), [false, false]);
      assert.deepEqual(swipe(doc.querySelector("a")!, 250, 110), [
        false,
        false,
      ]);
      assert.deepEqual(messages, ["next", "previous"]);
    } finally {
      window.close();
    }
  }
});

test("Original reports its first position before the frame's assets finish loading", () => {
  const origin = "https://bookmarkable.test";
  const dom = new JSDOM(
    attachReaderFrameTracking(
      '<html><body><img src="https://example.org/slow.png"></body></html>',
      origin,
      "test",
      true,
      false,
      "publisher_archive_header_noarchive",
    ),
    { runScripts: "outside-only" },
  );
  try {
    const window = dom.window;
    const messages: unknown[] = [];
    Object.defineProperty(window, "parent", {
      value: {
        postMessage(message: unknown, target: string) {
          assert.equal(target, origin);
          messages.push(message);
        },
      },
    });
    Object.defineProperty(window, "ResizeObserver", {
      value: class {
        observe() {}
      },
    });
    const scrollingElement = {
      scrollTop: 0,
      scrollHeight: 1200,
      clientHeight: 800,
    };
    Object.defineProperty(window.document, "scrollingElement", {
      value: scrollingElement,
    });
    assert.notEqual(window.document.readyState, "complete");
    window.eval(window.document.querySelector("script")!.textContent);
    assert.deepEqual(JSON.parse(JSON.stringify(messages)), [{
      type: "bookmarkable-position",
      kind: "initial",
      offset: 0,
      extent: 400,
      missingAssets: true,
      archiveRestriction: "publisher_archive_header_noarchive",
    }]);
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "2" }));
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "o" }));
    window.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "k", metaKey: true }),
    );
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "t" }));
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "s" }));
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "d" }));
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "c" }));
    window.dispatchEvent(new window.KeyboardEvent("keydown", { key: "l" }));
    window.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowRight" }),
    );
    window.dispatchEvent(
      new window.KeyboardEvent("keydown", { key: "ArrowLeft", repeat: true }),
    );
    assert.equal(messages.length, 8);
    assert.deepEqual(JSON.parse(JSON.stringify(messages.slice(3))), [
      { type: "bookmarkable-reader-shortcut", key: "t" },
      { type: "bookmarkable-reader-shortcut", key: "s" },
      { type: "bookmarkable-reader-shortcut", key: "d" },
      { type: "bookmarkable-reader-shortcut", key: "c" },
      { type: "bookmarkable-reader-shortcut", key: "ArrowRight" },
    ]);
    assert.deepEqual(JSON.parse(JSON.stringify(messages[2])), {
      type: "bookmarkable-command-palette",
    });
    assert.deepEqual(JSON.parse(JSON.stringify(messages[1])), {
      type: "bookmarkable-reader-shortcut",
      key: "2",
    });

    scrollingElement.scrollTop = 180;
    window.scrollTo = ({ top }: ScrollToOptions) => {
      scrollingElement.scrollTop = top ?? scrollingElement.scrollTop;
    };
    const scrollTopMessage = (sender: string) => {
      const event = new window.MessageEvent("message", {
        origin: sender,
        data: { type: "bookmarkable-scroll-top" },
      });
      Object.defineProperty(event, "source", { value: window.parent });
      window.dispatchEvent(event);
    };
    scrollTopMessage("https://publisher.test");
    assert.equal(scrollingElement.scrollTop, 180);
    scrollTopMessage(origin);
    assert.equal(scrollingElement.scrollTop, 0);
    assert.deepEqual(JSON.parse(JSON.stringify(messages.at(-1))), {
      type: "bookmarkable-position",
      kind: "scroll",
      offset: 0,
      extent: 400,
    });
  } finally {
    dom.window.close();
  }
});

test("Reader mode shortcuts use the picker’s normal submit buttons", () => {
  const dom = new JSDOM(`<details><form method="POST">
    <button name="mode" value="private" aria-pressed="true">Private</button>
    <button name="mode" value="proxied" aria-pressed="false">Proxied</button>
    <button name="mode" value="direct" aria-pressed="false">Direct</button>
  </form></details>`);
  try {
    const picker = dom.window.document.querySelector("details")!;
    const submissions: string[] = [];
    picker.addEventListener("submit", (event) => {
      event.preventDefault();
      submissions.push(
        ((event as SubmitEvent).submitter as HTMLButtonElement).value,
      );
    });
    const shortcuts = readerAssetShortcuts(() => picker);
    assert.equal(shortcuts["1"](), false);
    assert.equal(shortcuts["2"](), true);
    assert.equal(shortcuts["3"](), true);
    assert.deepEqual(submissions, ["proxied", "direct"]);
  } finally {
    dom.window.close();
  }
});

test("Original feed frame reports readiness and forwards shortcuts to the app origin", () => {
  const origin = "https://bookmarkable.test";
  const dom = new JSDOM(
    attachFeedFrameShortcuts(
      "<html><body>Article</body></html>",
      origin,
      "test",
      { archiveRestriction: "publisher_archive_meta_nocache" },
    ),
    { runScripts: "outside-only" },
  );
  try {
    const { window } = dom;
    const messages: unknown[] = [];
    Object.defineProperty(window, "parent", {
      value: {
        postMessage(message: unknown, target: string) {
          assert.equal(target, origin);
          messages.push(message);
        },
      },
    });
    const script = window.document.querySelector("script")!;
    assert.equal(script.nonce, "test");
    window.eval(script.textContent);
    for (
      const event of [
        { key: "a" },
        { key: "Escape", ctrlKey: true },
        { key: "Escape" },
        { key: "o" },
        { key: "s" },
        { key: "b" },
        { key: "l" },
        { key: "s", metaKey: true },
        { key: "b", repeat: true },
        { key: "?", shiftKey: true },
        { key: "3" },
        { key: "m", repeat: true },
        { key: "ArrowLeft" },
        { key: "ArrowRight", shiftKey: true },
        { key: "t" },
      ]
    ) {
      window.dispatchEvent(new window.KeyboardEvent("keydown", event));
    }
    assert.deepEqual(JSON.parse(JSON.stringify(messages)), [
      {
        type: feedFrameReadyEvent,
        archiveRestriction: "publisher_archive_meta_nocache",
      },
      { type: "bookmarkable-reader-shortcut", key: "Escape" },
      { type: "bookmarkable-reader-shortcut", key: "o" },
      { type: "bookmarkable-reader-shortcut", key: "s" },
      { type: "bookmarkable-reader-shortcut", key: "b" },
      { type: "bookmarkable-reader-shortcut", key: "?" },
      { type: "bookmarkable-reader-shortcut", key: "3" },
      { type: "bookmarkable-reader-shortcut", key: "ArrowLeft" },
    ]);
  } finally {
    dom.window.close();
  }
});

test("a feed frame reports scroll positions and accepts top requests from its parent", () => {
  const origin = "https://bookmarkable.test";
  const dom = new JSDOM(
    attachFeedFrameShortcuts(
      "<html><body>Article</body></html>",
      origin,
      "test",
    ),
    { runScripts: "outside-only" },
  );
  try {
    const { window } = dom;
    const messages: unknown[] = [];
    let jumps = 0;
    Object.defineProperty(window, "scrollTo", {
      value: ({ top }: ScrollToOptions) => {
        assert.equal(top, 0);
        jumps++;
      },
    });
    Object.defineProperty(window, "parent", {
      value: {
        postMessage(message: unknown, target: string) {
          assert.equal(target, origin);
          messages.push(message);
        },
      },
    });
    Object.defineProperty(window.document, "scrollingElement", {
      value: { scrollTop: 120, scrollHeight: 1600, clientHeight: 800 },
    });
    window.eval(window.document.querySelector("script")!.textContent);
    for (const sender of ["https://other.test", origin]) {
      window.dispatchEvent(
        new window.MessageEvent("message", {
          origin: sender,
          source: window.parent,
          data: { type: "bookmarkable-scroll-top" },
        }),
      );
    }
    assert.equal(jumps, 1);
    window.dispatchEvent(new window.Event("scroll"));
    assert.deepEqual(JSON.parse(JSON.stringify(messages.slice(1))), [{
      type: "bookmarkable-position",
      kind: "scroll",
      extent: 800,
      offset: 120,
    }]);
  } finally {
    dom.window.close();
  }
});

test("publisher proxying is the default and preserves an existing Private Reader preference", () => {
  const cookies = new Map<string, string>();
  assert.equal(preferredReaderAssets(cookies), "proxied");
  cookies.set(legacyPrivateReaderCookie, "on");
  assert.equal(preferredReaderAssets(cookies), "private");
  cookies.set(readerAssetsCookie, "direct");
  assert.equal(preferredReaderAssets(cookies), "direct");
  assert.equal(appAssetPolicy("direct"), undefined);
  assert.equal(appAssetPolicy("proxied"), "img-src 'self' data:");
  assert.equal(
    appAssetPolicy("private"),
    "img-src 'self' data:; frame-src 'none'",
  );
  assert.match(
    snapshotAssetPolicy("direct", "test"),
    /font-src data: https: http:/,
  );
  assert.doesNotMatch(snapshotAssetPolicy("proxied", "test"), /https?:/);
  assert.match(
    snapshotAssetPolicy("proxied", "test"),
    /script-src 'nonce-test'/,
  );
});

test("a temporary Original grant requires a matching browser token and is scoped to the article", () => {
  const values = new Map<string, string>();
  const id = "bookmark-id";
  const cookies: Pick<Cookies, "get" | "set" | "delete"> = {
    get: (name: string) => values.get(name),
    set(name, value, options) {
      assert.equal(options?.path, `/read/${id}`);
      assert.equal(options?.maxAge, 900);
      assert.equal(options?.httpOnly, true);
      assert.equal(options?.sameSite, "strict");
      values.set(name, value);
    },
    delete(name, options) {
      assert.equal(options?.path, `/read/${id}`);
      values.delete(name);
    },
  };
  const token = allowOriginalAssets(cookies, id);
  assert.equal(temporaryOriginalToken(cookies, token), token);
  assert.equal(temporaryOriginalToken(cookies, "a".repeat(48)), null);
  assert.equal(temporaryOriginalToken(cookies, null), null);
  values.set(readerAssetsCookie, "private");
  assert.equal(temporaryOriginalToken(cookies, token), null);
  values.delete(readerAssetsCookie);
  restoreOriginalProxy(cookies, id);
  assert.equal(temporaryOriginalToken(cookies, token), null);
  assert.equal(preferredReaderAssets(cookies), "proxied");
});

test("feed Reader defaults to Private and keeps Direct opt-in separate from saved articles", () => {
  const url = new URL("https://bookmarkable.test/feeds/read/article");
  const preferences = new Map([[readerAssetsCookie, "direct"]]);
  const cookies: Pick<Cookies, "get" | "set"> = {
    get: (name) => preferences.get(name),
    set(name, value, options) {
      assert.equal(options?.path, "/feeds/read");
      assert.equal(options?.sameSite, "strict");
      preferences.set(name, value);
    },
  };
  assert.equal(feedReaderAssets(url, cookies), "private");
  url.searchParams.set("assets", "direct");
  assert.equal(feedReaderAssets(url, cookies), "private");
  allowDirectFeedAssets(cookies);
  assert.equal(feedReaderAssets(url, cookies), "direct");
  url.searchParams.set("assets", "proxied");
  assert.equal(feedReaderAssets(url, cookies), "proxied");
  url.searchParams.delete("assets");
  assert.equal(feedReaderAssets(url, cookies), "private");
  assert.equal(preferredReaderAssets(cookies), "direct");
});

test("selecting a feed mode from the excerpt opens the full article in that layout", async () => {
  const modes = [
    ["private", "reader"],
    ["proxied", "original"],
    ["direct", "original"],
  ] as const;
  assert.deepEqual(
    assetModes.map(({ value }) => value),
    modes.map(([mode]) => mode),
  );

  for (const [mode, layout] of modes) {
    const values = new Map([[readerAssetsCookie, "proxied"]]);
    const cookies = {
      get: values.get.bind(values),
      set: values.set.bind(values),
      delete: values.delete.bind(values),
    };
    const url = new URL(
      "https://bookmarkable.test/feeds/read/article?/readerAssets&assets=proxied&style=reader&resume=1&feed=example",
    );
    const body = new URLSearchParams({ mode });
    const request = new Request(url, { method: "POST", body });

    await assert.rejects(
      () => changeFeedReaderAssets({ request, url, cookies }),
      (error) => {
        assert.ok(isRedirect(error));
        assert.equal(error.status, 303);
        const next = new URL(error.location, url);
        assert.equal(next.pathname, url.pathname);
        assert.deepEqual(Object.fromEntries(next.searchParams), {
          assets: mode,
          resume: "1",
          feed: "example",
          article: "1",
        });
        assert.equal(feedReaderAssets(next, cookies), mode);
        assert.equal(
          layoutForReaderMode(feedReaderAssets(next, cookies)),
          layout,
        );
        assert.equal(preferredReaderAssets(cookies), "proxied");
        return true;
      },
    );
  }
});

test("toggling feed tracker filtering keeps the feed excerpt open", async () => {
  const values = new Map<string, string>();
  const cookies = {
    get: values.get.bind(values),
    set: values.set.bind(values),
    delete: values.delete.bind(values),
  };
  const url = new URL(
    "https://bookmarkable.test/feeds/read/article?/readerAssets&assets=proxied",
  );
  const body = new URLSearchParams({ filter: "off" });
  const request = new Request(url, { method: "POST", body });

  await assert.rejects(
    () => changeFeedReaderAssets({ request, url, cookies }),
    (error) => {
      assert.ok(isRedirect(error));
      assert.equal(error.location, "/feeds/read/article?assets=proxied");
      return true;
    },
  );
  assert.equal(preferredTrackerFiltering(cookies), false);
});

test("proxied feed images require an account and item-scoped document token", () => {
  const sources = [
    "https://publisher.test/photo.png",
    "https://tracker.test/pixel.png",
  ];
  const token = registerFeedImages("owner", "item", sources);
  const { html } = renderProxiedReader(
    sources.map((url) => `<img src="${url}">`).join(""),
    (index) => `/image/${index}?token=${token}`,
    "https://publisher.test/article",
    domainPolicy(new Set(["tracker.test"]), new Set(), new Set(), true, "test"),
  );
  assert.match(html, /src="\/image\/0\?token=/);
  assert.doesNotMatch(html, /tracker\.test|publisher\.test|image\/1/);
  assert.equal(feedReaderImage("owner", "item", token, 0), sources[0]);
  assert.equal(feedReaderImage("owner", "other-item", token, 0), null);
  assert.equal(feedReaderImage("other-owner", "item", token, 0), null);
  assert.equal(feedReaderImage("owner", "item", token, 2), null);
});

test("Reader image paths resolve only indexed images from the saved version", () => {
  const source =
    '<p>Text <img src="https://example.org/one" srcset="https://example.org/large 2x"> end</p>';
  assert.equal(
    renderReaderImages(source, (index) => `/read/local/image/${index}`),
    '<p>Text <img src="/read/local/image/0"> end</p>',
  );
  assert.equal(savedReaderImage(source, 0), "https://example.org/one");
  assert.equal(savedReaderImage(source, 3), null);
  assert.equal(savedReaderImage(source, 128), null);
});

test("proxied assets honour publisher freshness and revalidate privately in the browser", async () => {
  const now = Date.parse("2026-11-19T10:00:00Z");
  const cache = publisherCache({
    "cache-control": "public, max-age=120",
    age: "95",
    etag: '"publisher-v1"',
    "last-modified": "Thu, 19 Nov 2026 09:00:00 GMT",
  }, now);
  assert.equal(cache.freshUntil, now + 25_000);
  assert.equal(
    publisherCache({ "cache-control": "no-cache" }, now).freshUntil,
    now,
  );
  assert.equal(
    publisherCache({ "cache-control": "private" }, now).shared,
    false,
  );
  const differentLifetimes = { "cache-control": "max-age=30, s-maxage=120" };
  assert.equal(
    publisherCache(differentLifetimes, now).freshUntil,
    now + 120_000,
  );
  assert.equal(
    publisherCache(differentLifetimes, now, "private").freshUntil,
    now + 30_000,
  );
  const asset = { source: new Uint8Array([1]), type: "image/png", cache };
  const request = (headers: HeadersInit = {}) =>
    new Request("https://bookmarkable.test/image", { headers });
  const full = publisherRasterResponse(request(), asset);
  assert.equal(full.headers.get("Cache-Control"), "private, no-cache");
  assert.equal(full.headers.get("ETag"), '"publisher-v1"');
  assert.equal(
    full.headers.get("Last-Modified"),
    "Thu, 19 Nov 2026 09:00:00 GMT",
  );
  assert.equal(full.headers.get("Vary"), "Cookie");
  const unchanged = publisherRasterResponse(
    request({ "If-None-Match": 'W/"publisher-v1"' }),
    asset,
  );
  assert.equal(unchanged.status, 304);
  assert.equal(unchanged.body, null);
  const restricted = {
    ...asset,
    cache: publisherCache({
      "cache-control": "no-store",
      etag: '"publisher-v1"',
    }),
  };
  const noStore = publisherRasterResponse(
    request({ "If-None-Match": '"publisher-v1"' }),
    restricted,
  );
  assert.equal(noStore.status, 200);
  assert.equal(noStore.headers.get("Cache-Control"), "private, no-store");
  assert.equal(noStore.headers.get("ETag"), null);
  let downloads = 0;
  const fromCache = cachePublisherAsset<typeof asset>(2);
  for (let i = 0; i < 2; i++) {
    await fromCache(
      "allowed",
      () =>
        Promise.resolve({
          ...asset,
          cache: publisherCache({ "cache-control": "max-age=60" }),
          source: new Uint8Array([++downloads]),
        }),
    );
    await fromCache(
      "restricted",
      () =>
        Promise.resolve({
          ...restricted,
          source: new Uint8Array([++downloads]),
        }),
    );
  }
  assert.equal(downloads, 3);
});

test("Original fetches assets concurrently, deduplicates URLs, and prefers a larger photo", async () => {
  const requests: string[] = [];
  let active = 0;
  let peak = 0;
  const image = async (url: string) => {
    requests.push(url);
    peak = Math.max(peak, ++active);
    await new Promise((resolve) => setTimeout(resolve, 5));
    active--;
    return {
      source: Buffer.from("image"),
      type: "image/png",
      cache: publisherCache({ "cache-control": "no-store" }),
    };
  };
  const images = Array.from(
    { length: 45 },
    (_, index) => `<img src="/image-${index}.png">`,
  ).join("");
  const snapshot = await proxyOriginalSnapshot(
    `<html><body><figure><picture><source media="(min-width: 900px)" srcset="/large.png 1200w"><source srcset="/small.png 450w, /large.png 1200w"><img src="/small.png"></picture></figure><img src="/large.png">${images}</body></html>`,
    "https://example.org/story",
    new AbortController().signal,
    { image, stylesheet: () => Promise.reject(), font: () => Promise.reject() },
  );
  assert.equal(peak, 8);
  assert.equal(requests.length, 32);
  assert.equal(requests.filter((url) => url.endsWith("/large.png")).length, 1);
  assert.ok(!requests.some((url) => url.endsWith("/small.png")));
  assert.match(snapshot.html, /data-bookmarkable-photo/);
  assert.match(snapshot.html, /height: auto !important/);
  const alternate = JSDOM.fragment(snapshot.html).querySelector("source");
  assert.equal(alternate?.getAttribute("media"), "(min-width: 900px)");
  assert.match(alternate?.getAttribute("srcset") ?? "", /^data:image\/png/);
  assert.equal(snapshot.noStore, true);
  assert.equal(snapshot.freshUntil, 0);
});

test("Proxied Original caps oversized article photos within the reader frame", async () => {
  const { html } = await proxyOriginalSnapshot(
    `<html><body><article>
      <img alt="Lead" src="/lead.png" width="2600" height="1800"
        style="max-width:none!important;max-height:none!important">
      <figure data-background-id="1"><img alt="Layer" src="/layer.png"></figure>
    </article><img alt="Publisher icon" src="/icon.png"></body></html>`,
    "https://example.org/story",
    new AbortController().signal,
    {
      image: () =>
        Promise.resolve({
          source: Buffer.from("image"),
          type: "image/png",
        }),
      font: () => Promise.reject(),
      stylesheet: () => Promise.reject(),
    },
  );
  const document = JSDOM.fragment(html);
  const lead = document.querySelector<HTMLImageElement>("img[alt=Lead]")!;
  assert.match(
    lead.getAttribute("style")!,
    /max-height:none!important.*height: auto !important; max-width: min\(100%, 960px\) !important; max-height: 70vh !important; object-fit: scale-down !important$/,
  );
  assert.equal(
    document.querySelectorAll("img[data-bookmarkable-photo]").length,
    1,
  );
});

test("Proxied Original falls back to smaller responsive photos", async () => {
  const requests: string[] = [];
  const { html } = await proxyOriginalSnapshot(
    `<html><body><picture>
      <source media="(min-width: 900px)" srcset="/wide.png 1200w, /wide-small.png 640w">
      <img src="/placeholder.png" srcset="/photo.png 1200w, /photo-small.png 640w">
    </picture></body></html>`,
    "https://example.org/story",
    new AbortController().signal,
    {
      image: (url) => {
        const path = new URL(url).pathname;
        requests.push(path);
        if (!path.endsWith("-small.png")) return Promise.reject();
        return Promise.resolve({
          source: Buffer.from(path),
          type: "image/png",
          cache: publisherCache({ "cache-control": "no-store" }),
        });
      },
      stylesheet: () => Promise.reject(),
      font: () => Promise.reject(),
    },
  );
  const picture = JSDOM.fragment(html).querySelector("picture");
  for (
    const [selector, attribute, path] of [
      ["source", "srcset", "/wide-small.png"],
      ["img", "src", "/photo-small.png"],
    ]
  ) {
    assert.equal(
      picture?.querySelector(selector)?.getAttribute(attribute),
      `data:image/png;base64,${Buffer.from(path).toString("base64")}`,
    );
  }
  assert.deepEqual(requests.sort(), [
    "/photo-small.png",
    "/photo.png",
    "/wide-small.png",
    "/wide.png",
  ]);
});

test("Proxied Original leaves a responsive photo unavailable instead of enlarging its preview", async () => {
  const preview =
    "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAAAAgABSK+kcQAAAABJRU5ErkJggg==";
  const requests: string[] = [];
  const { html, missingAssets } = await proxyOriginalSnapshot(
    `<html><body><article>
      <figure><img src="/preview.png" srcset="/preview.png 32w, /full.png 1200w" alt="Lead photo">
        <figcaption>Photo credit</figcaption></figure>
      <picture><source media="(min-width: 900px)" srcset="/wide.png 1200w">
        <source media="(max-width: 899px)" srcset="/narrow-preview.png 32w">
        <img src="${preview}" alt="Alternate photo">
      </picture>
      <img src="${preview}" alt="Standalone icon">
    </article></body></html>`,
    "https://example.org/story",
    new AbortController().signal,
    {
      image: (url) => {
        const path = new URL(url).pathname;
        requests.push(path);
        if (path.endsWith("preview.png")) {
          return Promise.resolve({
            source: Buffer.from(preview.split(",")[1], "base64"),
            type: "image/png",
          });
        }
        return Promise.reject();
      },
      font: () => Promise.reject(),
      stylesheet: () => Promise.reject(),
    },
  );
  const document = JSDOM.fragment(html);
  assert.equal(
    document.querySelector('img[alt="Lead photo"]')?.hasAttribute("src"),
    false,
  );
  assert.equal(
    document.querySelector('img[alt="Alternate photo"]')?.hasAttribute("src"),
    false,
  );
  assert.equal(document.querySelector("picture source"), null);
  assert.equal(
    document.querySelector('img[alt="Standalone icon"]')?.getAttribute("src"),
    preview,
  );
  assert.equal(
    document.querySelector("figcaption")?.textContent,
    "Photo credit",
  );
  assert.deepEqual(requests.sort(), ["/full.png", "/wide.png"]);
  assert.equal(missingAssets, true);
});

test("Proxied Original prioritises the article photo over queued fonts", async () => {
  const fonts = Array.from(
    { length: 40 },
    (_, index) =>
      `@font-face{font-family:f${index};src:url('/font-${index}.woff2')}`,
  ).join("");
  const requests: string[] = [];
  const cache = publisherCache({ "cache-control": "no-store" });
  const { html } = await proxyOriginalSnapshot(
    `<html><head><style>${fonts}</style></head><body><article>
      <figure><img src="/lead.png"></figure>
    </article></body></html>`,
    "https://example.org/story",
    new AbortController().signal,
    {
      image: () => {
        requests.push("photo");
        return Promise.resolve({
          source: Buffer.alloc(1024 * 1024),
          type: "image/png",
          cache,
        });
      },
      font: () => {
        requests.push("font");
        return Promise.resolve({
          source: Buffer.alloc(512 * 1024),
          type: "font/woff2",
          cache,
        });
      },
      stylesheet: () => Promise.reject(),
    },
  );
  assert.ok(requests.slice(0, 9).includes("photo"));
  assert.ok(requests.length <= 32);
  assert.match(html, /<img src="data:image\/png;base64,/);
});

test("Proxied Original leaves room for a stylesheet after photos finish", async () => {
  const images = Array.from(
    { length: 4 },
    (_, index) => `<img src="/photo-${index}.png">`,
  ).join("");
  const cache = publisherCache({ "cache-control": "no-store" });
  const { html } = await proxyOriginalSnapshot(
    `<html><head><link rel="stylesheet" href="/layout.css"></head>
      <body><article>${images}</article></body></html>`,
    "https://example.org/story",
    new AbortController().signal,
    {
      image: () =>
        Promise.resolve({
          source: Buffer.alloc(750 * 1024),
          type: "image/png",
          cache,
        }),
      font: () => Promise.reject(),
      stylesheet: async (url) => {
        await new Promise((resolve) => setTimeout(resolve, 0));
        return {
          css: `/*${
            "a".repeat(160 * 1024)
          }*/article{max-width:720px;margin:auto}`,
          url,
          cache,
        };
      },
    },
  );
  assert.match(html, /article\{max-width:720px;margin:auto\}/);
  assert.match(html, /<img src="data:image\/png;base64,/);
});

test("Proxied Original embeds stylesheet imports, images, and fonts and drops unavailable assets", async () => {
  const requests: string[] = [];
  const { html, missingAssets } = await proxyOriginalSnapshot(
    `<!doctype html><html><head>
      <base href="https://example.org/articles/story">
      <link rel="stylesheet" href="/layout.css" media="screen">
      <link rel="preconnect" href="https://tracker.test">
      <style>body{--decoration:url('inline.png')}</style>
      </head><body><picture><source srcset="different.png"><img src="photo.png"></picture>
      <img src="missing.png" alt="Missing">
      <p style="background-image:url('inset.png')">Article <a href="../related">Related</a></p>
      <script src="https://tracker.test/collector"></script>
      </body></html>`,
    "https://example.org/stored-url",
    new AbortController().signal,
    {
      image: (url) => {
        requests.push(url);
        if (url.endsWith("missing.png")) {
          return Promise.reject(new Error("Missing"));
        }
        return Promise.resolve({
          source: Buffer.from("image"),
          type: "image/png",
        });
      },
      font: (url) => {
        requests.push(url);
        return Promise.resolve({
          source: Buffer.from("wOF2"),
          type: "font/woff2",
        });
      },
      stylesheet: (url) => {
        requests.push(url);
        return Promise.resolve(
          url.endsWith("layout.css")
            ? {
              css: `@import "nested.css" print;
            @font-face{font-family:sample;src:url(type.woff2)}
            main{background-image:image-set("first.png" 1x,url(second.png) 2x)}`,
              url: "https://cdn.example.org/css/layout.css",
            }
            : {
              css: ".nested{background:url('../nested.png')}",
              url,
            },
        );
      },
    },
  );
  assert.equal(missingAssets, true);
  assert.doesNotMatch(html, /Some publisher assets/);
  for (
    const url of [
      "https://example.org/layout.css",
      "https://cdn.example.org/css/nested.css",
      "https://cdn.example.org/nested.png",
      "https://cdn.example.org/css/type.woff2",
      "https://cdn.example.org/css/first.png",
      "https://cdn.example.org/css/second.png",
      "https://example.org/articles/inline.png",
      "https://example.org/articles/photo.png",
      "https://example.org/articles/missing.png",
      "https://example.org/articles/inset.png",
    ]
  ) assert.ok(requests.includes(url), url);
  assert.equal(requests.length, 10);
  assert.doesNotMatch(
    html,
    /tracker\.test|<base|<source|srcset|@import|different\.png/,
  );
  const document = JSDOM.fragment(html);
  assert.match(
    document.querySelector('style[media="screen"]')?.textContent ?? "",
    /@media print/,
  );
  assert.match(
    document.querySelector('style[media="screen"]')?.textContent ?? "",
    /data:font\/woff2/,
  );
  assert.match(
    document.querySelector("img")?.getAttribute("src") ?? "",
    /^data:image\/png/,
  );
  assert.equal(
    document.querySelector('img[alt="Missing"]')?.hasAttribute("src"),
    false,
  );
  assert.equal(
    document.querySelector("a")?.getAttribute("href"),
    "https://example.org/related",
  );
});
