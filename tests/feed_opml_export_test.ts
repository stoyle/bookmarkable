import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { parseOpml } from "../src/lib/server/feed-format.ts";
import { renderFeedOpml } from "../src/lib/server/feed-opml-export.ts";

test("feed OPML round-trips folders, unfiled feeds, and escaped XML attributes", () => {
  const web = "https://example.org/rss?topic=tech&latest=1";
  const name = 'News / Oslo & "Tech"';
  const xml = renderFeedOpml([
    { url: "https://example.org/atom", title: "", folder: null },
    { url: web, title: "<Tech> & 🗞️\u0001", folder: name },
  ]);
  assert.match(xml, /<opml version="2.0">/);
  assert.deepEqual(parseOpml(Buffer.from(xml)), {
    feeds: [
      { url: "https://example.org/atom", title: "https://example.org/atom" },
      { url: web, title: "<Tech> & 🗞️", folder: name },
    ],
    invalid: 0,
    repeated: 0,
  });
  assert.deepEqual(parseOpml(Buffer.from(renderFeedOpml([]))).feeds, []);
});
