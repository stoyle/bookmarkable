import { test } from "node:test";
import assert from "node:assert/strict";
import { parseArticle } from "../src/lib/server/parse-article.ts";

test("article worker prioritizes reader requests and skips canceled queued work", async () => {
  const page = {
    source: new TextEncoder().encode("# Test title\n\nTest article text."),
    url: "https://example.test/test.md",
    contentType: "text/markdown",
  };
  const order: string[] = [];
  const capture = (name: string) =>
    parseArticle({ kind: "capture", page }, undefined, true).then((article) => {
      assert.match(article.html, /Test article text/);
      order.push(name);
    });

  const running = capture("running");
  const background = capture("background");
  const abort = new AbortController();
  const canceled = assert.rejects(
    parseArticle({ kind: "live", page, includeImages: false }, abort.signal),
    { name: "AbortError" },
  );
  abort.abort();
  const foreground = parseArticle({
    kind: "live",
    page,
    includeImages: false,
  }).then((article) => {
    assert.equal(article.title, "Test title");
    order.push("foreground");
  });
  await Promise.all([running, background, canceled, foreground]);
  assert.deepEqual(order, ["running", "foreground", "background"]);
});

test("the article worker prepares link previews and bookmark metadata", async () => {
  const page = {
    source: new TextEncoder().encode(
      '<title>Example article</title><meta name="description" content="Example summary">' +
        '<meta property="og:site_name" content="Example publisher">' +
        "<article><p>" +
        "Some readable article text. ".repeat(30) +
        "</p></article>",
    ),
    url: "https://example.test/article",
    contentType: "text/html",
  };
  assert.deepEqual(await parseArticle({ kind: "preview", page }), {
    domain: "example.test",
    title: "Example article",
    description: "Example summary",
    thumbnailUrl: null,
  });
  const metadata = await parseArticle({ kind: "metadata", page });
  assert.equal(metadata.publisher, "Example publisher");
  assert.ok(metadata.readingMinutes);
});

test("feed parsing uses only the supplied byte range across worker messages", async () => {
  const data = new TextEncoder().encode(
    "junk<rss><channel><title>News</title><item><title>Test</title>" +
      "<link>https://example.test/story</link></item></channel></rss>junk",
  );
  const page = {
    source: data.subarray(4, -4),
    url: "https://example.test/feed",
    contentType: "application/rss+xml",
  };
  const parsed = await parseArticle({ kind: "feed", page }, undefined, true);
  assert.equal(parsed.title, "News");
  assert.equal(parsed.entries[0].url, "https://example.test/story");
  await assert.rejects(
    parseArticle({ kind: "feed", page: { ...page, source: data } }),
  );
});

test("queued source bytes are bounded with room for a reader during imports", async () => {
  const page = {
    source: new TextEncoder().encode("# Test title\n\nTest article text."),
    url: "https://example.test/test.md",
    contentType: "text/markdown",
  };
  const running = parseArticle({ kind: "capture", page });
  const cancel = new AbortController();
  const large = { ...page, source: new Uint8Array(3 * 1024 * 1024) };
  const enqueue = (lowPriority: boolean) =>
    parseArticle({ kind: "capture", page: large }, cancel.signal, lowPriority);
  // Fill the queue synchronously, before the running job can finish.
  const pending = Array.from({ length: 9 }, () =>
    assert.rejects(enqueue(true), { name: "AbortError" }),
  );
  pending.push(
    assert.rejects(enqueue(true), { code: "reader_busy" }),
    assert.rejects(enqueue(false), { name: "AbortError" }),
    assert.rejects(enqueue(false), { code: "reader_busy" }),
  );
  cancel.abort();
  await Promise.all([running, ...pending]);
  assert.equal(
    (await parseArticle({ kind: "capture", page })).title,
    "Test title",
  );
});
