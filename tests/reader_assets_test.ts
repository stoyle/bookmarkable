import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { JSDOM } from "jsdom";
import type { Cookies } from "@sveltejs/kit";
import {
  legacyPrivateReaderCookie,
  readerAssetsCookie,
} from "../src/lib/reader-assets.ts";
import {
  allowOriginalAssets,
  appAssetPolicy,
  preferredReaderAssets,
  restoreOriginalProxy,
  snapshotAssetPolicy,
  temporaryOriginalToken,
} from "../src/lib/server/reader-assets.ts";
import {
  renderReaderImages,
  savedReaderImage,
} from "../src/lib/server/reader-images.ts";
import { proxyOriginalSnapshot } from "../src/lib/server/proxied-snapshot.ts";

Deno.test("publisher proxying is the default and preserves an existing Private Reader preference", () => {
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
    /font-src https: http: data:/,
  );
  assert.doesNotMatch(snapshotAssetPolicy("proxied", "test"), /https?:/);
  assert.match(
    snapshotAssetPolicy("proxied", "test"),
    /script-src 'nonce-test'/,
  );
});

Deno.test("a temporary Original grant requires a matching browser token and is scoped to the article", () => {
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

Deno.test("Reader image paths resolve only indexed images from the saved version", () => {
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

Deno.test("Proxied Original embeds stylesheet imports, images, and fonts and drops unavailable assets", async () => {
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
