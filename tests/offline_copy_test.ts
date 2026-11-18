import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { JSDOM } from "jsdom";
import {
  makeOfflineCopy,
  offlinePolicy,
} from "../src/lib/server/offline-copy.ts";

const raster = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBXsAAAAASUVORK5CYII=",
  "base64",
);

Deno.test("offline snapshots embed publisher styles and assets and block remote content", async () => {
  const images: string[] = [];
  const styles: string[] = [];
  const html = await makeOfflineCopy(
    {
      title: "Article snapshot",
      url: "https://example.org/old-address",
      original:
        `<html><head><base href="https://example.org/post/"><link rel="stylesheet" href="layout.css" media="screen">
      <style>.inline { color: navy; }</style></head>
      <body><img src="illustration.png" srcset="two.png 2x" onerror="throw 0">
      <img src="illustration.png"><img src="missing.png"><a href="reference">Reference</a>
      <script>throw 0</script><iframe src="https://example.net/frame"></iframe></body></html>`,
      reader: null,
    },
    new AbortController().signal,
    {
      image: (url) => {
        images.push(url);
        return url.endsWith("/missing.png")
          ? Promise.reject(new Error("Missing"))
          : Promise.resolve({ source: raster, type: "image/png" });
      },
      stylesheet: (url) => {
        styles.push(url);
        return Promise.resolve({
          url: "https://cdn.example.org/assets/layout.css",
          css:
            '@import url(another.css); .article { color: blue; background-image: url("pattern.png"); }',
        });
      },
    },
  );
  assert.deepEqual(images, [
    "https://example.org/post/illustration.png",
    "https://example.org/post/missing.png",
    "https://cdn.example.org/assets/pattern.png",
  ]);
  assert.deepEqual(styles, ["https://example.org/post/layout.css"]);
  const dom = new JSDOM(html);
  const { document } = dom.window;
  try {
    assert.equal(document.title, "Article snapshot");
    assert.equal(
      document.querySelector("meta[http-equiv]")?.getAttribute("content"),
      offlinePolicy,
    );
    assert.equal(
      document.querySelectorAll(
        "script, iframe, base, link, [onerror], [srcset]",
      ).length,
      0,
    );
    assert.match(
      document.querySelector("style[media='screen']")?.textContent ?? "",
      /color: blue;.*url\("data:image\/png/,
    );
    assert.doesNotMatch(html, /another\.css|two\.png/);
    assert.match(
      document.querySelector("img")?.getAttribute("src") ?? "",
      /^data:image\/png;base64,/,
    );
    assert.equal(document.querySelectorAll("img:not([src])").length, 1);
    assert.match(
      document.body.textContent ?? "",
      /Some publisher assets were unavailable/,
    );
    assert.equal(
      document.querySelector("a[href$='reference']")?.getAttribute("href"),
      "https://example.org/post/reference",
    );
  } finally {
    dom.window.close();
  }
});

Deno.test("offline Reader fallback is styled and respects an expired asset budget", async () => {
  const html = await makeOfflineCopy(
    {
      title: "A clean copy",
      url: "https://example.org/article",
      original: null,
      reader: "<p>Words that survive offline.</p><img src='/lost.png'>",
    },
    AbortSignal.abort(),
    {
      image: () => Promise.reject(new Error("Should not fetch after abort")),
      stylesheet: () =>
        Promise.reject(new Error("Should not fetch after abort")),
    },
  );
  assert.match(html, /<h1>A clean copy<\/h1>/);
  assert.match(html, /Words that survive offline/);
  assert.match(html, /Some publisher assets were unavailable/);
  assert.doesNotMatch(html, /src="\/lost.png"/);
});
