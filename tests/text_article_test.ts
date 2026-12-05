import { test } from "node:test";
import assert from "node:assert/strict";
import {
  extractArticle,
  extractLiveArticle,
  privateReaderHtml,
} from "../src/lib/server/article.ts";
import {
  readBookmarkMetadata,
  readLinkPreview,
} from "../src/lib/server/link-preview.ts";

const encode = (text: string) => new TextEncoder().encode(text);

test("plain text preserves spacing, escapes markup, and produces searchable text", () => {
  const page = {
    source: encode("  A < B & C\r\n\r\n**Still plain text.**"),
    url: "https://example.org/Reading%20notes.txt",
    contentType: "text/plain; charset=utf-8",
  };
  const article = extractArticle(page);
  assert.equal(article.title, "Reading notes.txt");
  assert.equal(
    article.html,
    "<pre>  A &lt; B &amp; C\n\n**Still plain text.**</pre>",
  );
  assert.equal(article.text, "A < B & C **Still plain text.**");
  assert.equal(article.originalHtml, null);
  assert.equal(privateReaderHtml(article.html), article.html);
  assert.equal(readLinkPreview(page).description, article.excerpt);
});

test("Markdown produces safe Reader markup and previews for either text media type", () => {
  const source = encode(
    "# Field notes\n\n## Details\n\n- **Important**\n- [Guide](guide.txt)\n\n```\nA < B\n```\n\n<script>alert(1)</script>\n\n[Unsafe](javascript:alert%281%29)\n\n![Photo](https://example.org/image.jpg)",
  );
  for (
    const page of [
      {
        source,
        url: "https://example.org/docs/field",
        contentType: "text/markdown; charset=UTF-8",
      },
      {
        source,
        url: "https://example.org/docs/field.MD?raw=1",
        contentType: "text/plain",
      },
    ]
  ) {
    const article = extractArticle(page);
    assert.equal(article.title, "Field notes");
    assert.match(article.html, /<h2>Details<\/h2>/);
    assert.match(article.html, /<li><strong>Important<\/strong><\/li>/);
    assert.match(article.html, /<pre><code>A &lt; B/);
    assert.match(article.html, /href="https:\/\/example.org\/docs\/guide.txt"/);
    assert.doesNotMatch(
      article.html,
      /<h1>|<img|<script|javascript:|alert\(1\)/,
    );
    assert.match(article.text, /Details Important Guide A < B/);
    assert.deepEqual(article.readerImages, []);
    assert.equal(extractLiveArticle(page, true).html, article.html);
    assert.equal(readLinkPreview(page).title, "Field notes");
    assert.equal(readBookmarkMetadata(page).readingMinutes, 1);
  }
});

test("text extraction honors the advertised encoding and rejects unreadable or oversized documents", () => {
  const page = {
    source: Uint8Array.of(0x63, 0x61, 0x66, 0xe9),
    url: "https://example.org/notes.txt",
    contentType: 'text/plain; charset="windows-1252"',
  };
  assert.equal(extractArticle(page).text, "café");
  assert.throws(() => extractArticle({ ...page, contentType: "text/plain" }), {
    code: "extraction_failed",
  });
  assert.throws(() => extractArticle({ ...page, source: encode("\n \n") }), {
    code: "extraction_failed",
  });
  assert.throws(
    () => extractArticle({ ...page, source: encode("x".repeat(180_001)) }),
    { code: "content_too_large" },
  );
});
