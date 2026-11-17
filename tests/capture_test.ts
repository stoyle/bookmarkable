import assert from "node:assert/strict";
import { extractArticle } from "../src/lib/server/article.ts";
import {
  fetchPublicPage,
  isPublicAddress,
} from "../src/lib/server/public-url.ts";

Deno.test("article extraction preserves readable structure and strips active content", () => {
  const source = new TextEncoder().encode(`
    <html><head><title>Making a reader</title></head><body>
      <article>
        <p>Making a reader</p>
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
      </article>
    </body></html>
  `);

  const article = extractArticle({
    source,
    url: "https://example.org/articles/readers",
    contentType: "text/html; charset=utf-8",
  });
  assert.equal(article.title, "Making a reader");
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
