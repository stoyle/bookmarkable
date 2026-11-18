import assert from "node:assert/strict";
import { extractArticle } from "../src/lib/server/article.ts";
import { styleOriginalSnapshot } from "../src/lib/server/original-article.ts";
import {
  fetchPublicPage,
  isPublicAddress,
} from "../src/lib/server/public-url.ts";

Deno.test("article extraction preserves readable structure and strips active content", () => {
  const source = new TextEncoder().encode(`
    <html><head>
      <title>Making a reader</title>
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
        <p>${
    "A long article needs enough prose for Readability to recognize its content. "
      .repeat(10)
  }</p>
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
});

Deno.test("article fetching rejects non-public address ranges", async () => {
  for (
    const address of [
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
    ]
  ) {
    assert.equal(isPublicAddress(address), false, address);
  }
  assert.equal(isPublicAddress("8.8.8.8"), true);
  assert.equal(isPublicAddress("2001:4860:4860::8888"), true);
  await assert.rejects(fetchPublicPage("http://127.0.0.1"), /not public/);
});

Deno.test("original snapshot styles target script-driven NRK panels in older captures", () => {
  const html = "<html><head><style>body { color: navy; }</style></HEAD>" +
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
