import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { Readable } from "node:stream";
import { brotliCompressSync, gzipSync } from "node:zlib";
import {
  extractArticle,
  privateReaderHtml,
} from "../src/lib/server/article.ts";
import { styleOriginalSnapshot } from "../src/lib/server/original-article.ts";
import {
  fetchPublicPage,
  isPublicAddress,
  readResponseBody,
} from "../src/lib/server/public-url.ts";

test("article extraction preserves readable structure and strips active content", () => {
  const source = new TextEncoder().encode(`
    <html lang="en-GB"><head>
      <title>Making a reader</title>
      <meta name="author" content="Ada Reader">
      <meta property="og:site_name" content="The Reader Journal">
      <meta property="article:section" content="Technology">
      <meta property="article:published_time" content="2026-09-14T23:30:00-05:00">
      <meta name="description" content="A guide to making a reader.">
      <link rel="canonical" href="/articles/making-a-reader">
      <script type="application/ld+json">
        {"@graph":[{"@type":"Organization","dateModified":"1999-01-01"},
          {"@type":"NewsArticle","dateModified":"2026-10-01"}]}
      </script>
      <link rel="stylesheet" href="/article.css">
      <link rel="preload" as="script" href="/tracking.js">
      <meta http-equiv="refresh" content="1;url=/redirect">
      <style>body { background: #123456; }</style>
    </head><body class="publisher-theme">
      <header><nav>Publisher menu</nav></header>
      <main><article>
        <p>Making a reader</p>
        <header><h1>Article heading</h1></header>
        <details><summary>Empty table of contents</summary></details>
        <p>${"A long article needs enough prose for Readability to recognize its content. ".repeat(
          10,
        )}</p>
        <h2>Testing the output</h2>
        <pre><code>const answer = 42;</code></pre>
        <figure><img src="figures/diagram.png" onerror="alert(1)" alt="Diagram"><figcaption>A diagram</figcaption></figure>
        <p><a href="/notes">Reference</a> <a href="javascript:alert(1)">Unsafe link</a></p>
        <script>alert("unexpected")</script>
      </article></main>
      <footer role="contentinfo">Publisher footer</footer>
    </body></html>
  `);

  const article = extractArticle({
    source,
    url: "https://example.org/articles/readers",
    contentType: "text/html; charset=utf-8",
  });
  assert.equal(article.title, "Making a reader");
  assert.equal(article.byline, "Ada Reader");
  assert.deepEqual(article.readerImages, [
    "https://example.org/articles/figures/diagram.png",
  ]);
  assert.deepEqual(article.metadata, {
    publisher: "The Reader Journal",
    publishedOn: "2026-09-14",
    updatedOn: "2026-10-01",
    language: "en-GB",
    section: "Technology",
    description: "A guide to making a reader.",
    canonicalUrl: "https://example.org/articles/making-a-reader",
    capturedUrl: "https://example.org/articles/readers",
  });
  assert.ok(article.originalHtml);
  assert.match(
    article.originalHtml,
    /<base href="https:\/\/example\.org\/articles\/readers">/,
  );
  assert.match(article.originalHtml, /rel="stylesheet" href="\/article\.css"/);
  assert.match(
    article.originalHtml,
    /<style>body \{ background: #123456; \}<\/style>/,
  );
  assert.match(article.originalHtml, /<body class="publisher-theme">/);
  assert.match(
    article.originalHtml,
    /<header><h1>Article heading<\/h1><\/header>/,
  );
  assert.doesNotMatch(article.originalHtml, /Publisher menu|Publisher footer/);
  assert.match(
    article.originalHtml,
    /href="\/notes" target="_blank" rel="noopener noreferrer"/,
  );
  assert.doesNotMatch(
    article.originalHtml,
    /tracking\.js|http-equiv|javascript:|onerror|<script/,
  );
  assert.match(article.text, /Testing the output const answer = 42;/);
  assert.match(article.html, /<pre><code>const answer = 42;<\/code><\/pre>/);
  assert.match(
    article.html,
    /src="https:\/\/example\.org\/articles\/figures\/diagram\.png"/,
  );
  assert.match(article.html, /href="https:\/\/example\.org\/notes"/);
  assert.doesNotMatch(
    article.html,
    /javascript:|onerror|<script|<p>Making a reader<|Empty table of contents/,
  );
  const temporary = extractArticle(
    {
      source,
      url: "https://example.org/articles/readers",
      contentType: "text/html; charset=utf-8",
    },
    { temporary: true },
  );
  assert.equal(temporary.originalHtml, "");
  assert.deepEqual(temporary.readerImages, []);
  assert.match(temporary.html, /<pre><code>const answer = 42;<\/code><\/pre>/);
  assert.match(temporary.html, /href="https:\/\/example\.org\/notes"/);
  assert.doesNotMatch(
    temporary.html,
    /javascript:|onerror|<script|<img|<style/,
  );
  const withImages = extractArticle(
    {
      source,
      url: "https://example.org/articles/readers",
      contentType: "text/html; charset=utf-8",
    },
    { temporary: true, includeImages: true },
  );
  assert.equal(withImages.originalHtml, "");
  assert.deepEqual(withImages.readerImages, article.readerImages);
  assert.match(withImages.html, /referrerpolicy="no-referrer"/);
  assert.doesNotMatch(withImages.html, /onerror|<script|<style/);
});

test("Private Reader preserves article text and removes publisher assets from stored HTML", () => {
  const html = privateReaderHtml(`
    <link rel="stylesheet" href="https://example.org/remote.css">
    <style>@import "https://example.org/remote.css";</style>
    <h2>Heading</h2><p style="background: url(https://example.org/remote.png)">Text</p>
    <ol start="3"><li>Item</li></ol><pre><code>Code</code></pre>
    <figure><img src="https://example.org/remote.png" srcset="https://example.org/remote2.png">
    <figcaption>Caption</figcaption></figure>
    <iframe src="https://example.org/embed"></iframe>
    <a href="https://example.org/source" ping="https://example.org/track">Source</a>
  `);
  assert.match(html, /<h2>Heading<\/h2><p>Text<\/p>/);
  assert.match(html, /<ol start="3"><li>Item<\/li><\/ol>/);
  assert.match(html, /<pre><code>Code<\/code><\/pre>/);
  assert.match(html, /<figcaption>Caption<\/figcaption>/);
  assert.match(
    html,
    /<a href="https:\/\/example\.org\/source" rel="noreferrer noopener" target="_blank">Source<\/a>/,
  );
  assert.doesNotMatch(html, /remote|<img|<iframe|embed|track|<style/);
});

test("article fetching rejects non-public address ranges", async () => {
  for (const address of [
    "127.0.0.1",
    "10.0.0.1",
    "100.64.0.1",
    "169.254.169.254",
    "192.168.1.1",
    "::1",
    "fc00::1",
    "fe80::1",
    "::ffff:8.8.8.8",
    "2002:0808:0808::1",
  ]) {
    assert.equal(isPublicAddress(address), false, address);
  }
  assert.equal(isPublicAddress("8.8.8.8"), true);
  assert.equal(isPublicAddress("2001:4860:4860::8888"), true);
  await assert.rejects(fetchPublicPage("http://127.0.0.1"), /not public/);
});

test("original snapshot styles target script-driven NRK panels in older captures", () => {
  const html =
    "<html><head><style>body { color: navy; }</style></HEAD>" +
    "<body><article><h1>Saved article</h1></article></body></html>";
  const styled = styleOriginalSnapshot(html);
  assert.match(styled, /<style>body \{ color: navy; \}<\/style>/);
  assert.match(
    styled,
    /:has\(> \[data-show-background\]\[class\*="dhis__card--"\]\)/,
  );
  assert.match(styled, /\[data-background-id\] \{\s*contain: none !important/);
  assert.match(
    styled,
    /@media \(prefers-reduced-motion: no-preference\) \{[\s\S]*?\[data-background-id\] \{\s*position: sticky !important;\s*top: 0/,
  );
  assert.match(
    styled,
    /\[data-show-background\] :is\([^\n]+\) \{\s*opacity: 1 !important/,
  );
  assert.match(
    styled,
    /animation-timeline: var\(--bookmarkable-nrk-timeline, none\)/,
  );
  assert.match(
    styled,
    /\[data-show-background="2"\] p \{\s*view-timeline-name: --bookmarkable-nrk-2/,
  );
  assert.match(
    styled,
    /\[data-layer-animation\]\) > picture \{\s*grid-area: 1 \/ 1/,
  );
  assert.match(
    styled,
    /<\/style><\/head><body><article><h1>Saved article<\/h1>/,
  );
});

test("capture decodes gzip and Brotli and accepts uncompressed responses", async () => {
  const html = Buffer.from("<html><p>Test content.</p></html>".repeat(120));
  for (const [encoding, transfer] of [
    ["identity", html],
    ["gzip", gzipSync(html)],
    ["br", brotliCompressSync(html)],
  ] as const) {
    const result = await readResponseBody(
      Readable.from([transfer.subarray(0, 10), transfer.subarray(10)]),
      encoding,
      html.length,
    );
    assert.deepEqual(result.source, html);
    assert.equal(result.transferredBytes, transfer.length);
  }
});

test("capture bounds both encoded and decoded response bytes", async () => {
  const html = Buffer.from("<p>Sample content</p>".repeat(120));
  const encoded = gzipSync(html);
  assert.ok(encoded.length < html.length);
  await assert.rejects(
    readResponseBody(Readable.from([encoded]), "gzip", encoded.length - 1),
    { code: "content_too_large" },
  );
  await assert.rejects(
    readResponseBody(Readable.from([encoded]), "gzip", html.length - 1),
    { code: "content_too_large" },
  );
  await assert.rejects(
    readResponseBody(Readable.from([html]), "identity", html.length - 1),
    { code: "content_too_large" },
  );
});

test("capture propagates cancellation and rejects invalid or unrecognized compression", async () => {
  const buffer = Buffer.from("Not a compressed page");
  await assert.rejects(
    readResponseBody(Readable.from([buffer]), "zstd", 1024),
    { code: "unsupported_encoding" },
  );
  await assert.rejects(readResponseBody(Readable.from([buffer]), "br", 1024));
  const controller = new AbortController();
  const pending = readResponseBody(
    new Readable({ read() {} }),
    "gzip",
    1024,
    controller.signal,
  );
  controller.abort(new DOMException("Timed out", "TimeoutError"));
  await assert.rejects(pending, { name: "AbortError" });
});
