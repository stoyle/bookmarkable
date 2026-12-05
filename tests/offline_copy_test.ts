import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { JSDOM } from "jsdom";
import { privateReaderHtml } from "../src/lib/server/article.ts";
import {
  makeOfflineCopy,
  offlinePolicy,
} from "../src/lib/server/offline-copy.ts";

const raster = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aBXsAAAAASUVORK5CYII=",
  "base64",
);

test("Private Reader downloads never fetch publisher assets", async () => {
  const requested: string[] = [];
  const unexpected = (url: string) => {
    requested.push(url);
    return Promise.reject(new Error("Unexpected asset request"));
  };
  const html = await makeOfflineCopy(
    {
      title: "Private copy",
      url: "https://example.org/article",
      original: null,
      reader: privateReaderHtml(`<p>Saved article</p>
        <figure><img src="https://example.org/asset.png"><figcaption>Caption</figcaption></figure>
        <link rel="stylesheet" href="https://example.org/asset.css">`),
    },
    new AbortController().signal,
    { image: unexpected, stylesheet: unexpected },
  );
  assert.match(html, /<p>Saved article<\/p>/);
  assert.match(html, /<figcaption>Caption<\/figcaption>/);
  assert.deepEqual(requested, []);
});

test("offline snapshots embed publisher styles and assets and block remote content", async () => {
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

test("offline Reader preserves article structure and metadata with an expired asset budget", async () => {
  const html = await makeOfflineCopy(
    {
      title: "A clean copy",
      url: "https://example.org/article",
      original: null,
      byline: "Alex & Dana",
      capturedAt: new Date("2026-11-17T13:14:00Z"),
      reader: `<p style="color:red">Words that survive offline.</p>
        <figure><img src="/lost.png" alt="The illustration"><figcaption>From the archive</figcaption></figure>
        <img src="data:image/png;base64,${raster.toString("base64")}">
        <table><tbody><tr><td>A result</td></tr></tbody></table>
        <pre><code>const count = 1;</code></pre>`,
    },
    AbortSignal.abort(),
    {
      image: () => Promise.reject(new Error("Should not fetch after abort")),
      stylesheet: () =>
        Promise.reject(new Error("Should not fetch after abort")),
    },
  );
  const dom = new JSDOM(html);
  const { document } = dom.window;
  try {
    assert.equal(
      document.querySelector("header h1")?.textContent,
      "A clean copy",
    );
    assert.equal(
      document.querySelector("header a")?.getAttribute("href"),
      "https://example.org/article",
    );
    assert.match(
      document.querySelector(".offline-meta")?.textContent ?? "",
      /Alex & Dana/,
    );
    assert.equal(
      document.querySelector("time")?.dateTime,
      "2026-11-17T13:14:00.000Z",
    );
    assert.equal(
      document.querySelector("article p")?.textContent,
      "Words that survive offline.",
    );
    assert.equal(document.querySelectorAll("article [style]").length, 0);
    assert.equal(
      document.querySelector("figure .offline-image")?.textContent,
      "Image unavailable — The illustration",
    );
    assert.equal(
      document.querySelector("figcaption")?.textContent,
      "From the archive",
    );
    assert.match(
      document.querySelector("img")?.src ?? "",
      /^data:image\/png;base64,/,
    );
    assert.equal(
      document.querySelector(".offline-table td")?.textContent,
      "A result",
    );
    assert.equal(
      document.querySelector("pre code")?.textContent,
      "const count = 1;",
    );
    assert.match(
      document.querySelector("footer")?.textContent ?? "",
      /Some publisher images were unavailable/,
    );
    assert.match(
      document.querySelector("style")?.textContent ?? "",
      /@media print/,
    );
    assert.doesNotMatch(html, /src="\/lost.png"/);
  } finally {
    dom.window.close();
  }
});
