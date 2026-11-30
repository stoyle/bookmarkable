import assert from "node:assert/strict";
import { parseArticle } from "../src/lib/server/parse-article.ts";

Deno.test("article worker prioritizes reader requests and skips canceled queued work", async () => {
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
  const foreground = parseArticle({ kind: "live", page, includeImages: false })
    .then((article) => {
      assert.equal(article.title, "Test title");
      order.push("foreground");
    });
  await Promise.all([running, background, canceled, foreground]);
  assert.deepEqual(order, ["running", "foreground", "background"]);
});
