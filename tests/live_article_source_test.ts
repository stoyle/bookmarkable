import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import {
  cachedLiveArticleSource,
  rememberLiveArticleSource,
} from "../src/lib/server/live-article-source.ts";

test("first private capture can reuse a fresh source for the same reader and policy", () => {
  const url = "https://example.org/story";
  const key = "test-policy";
  const page = {
    url,
    source: Buffer.from("<article>Example</article>"),
    contentType: "text/html",
    headers: { "cache-control": "s-maxage=300" },
    encoding: "identity",
    transferredBytes: 26,
    notModified: false,
    archiveRestriction: undefined,
  };
  const remember = (source = page, restriction?: string) =>
    rememberLiveArticleSource("one", url, key, source, restriction);

  remember();
  assert.equal(cachedLiveArticleSource("one", url, key), page);
  assert.equal(cachedLiveArticleSource("two", url, key), undefined);
  assert.equal(cachedLiveArticleSource("one", url, "new-policy"), undefined);

  for (const directives of ["no-store", "no-cache", "private", "s-maxage=0"]) {
    remember();
    remember({ ...page, headers: { "cache-control": directives } });
    assert.equal(cachedLiveArticleSource("one", url, key), undefined);
  }
  const varying = {
    ...page,
    headers: { ...page.headers, vary: "Accept, RSC, Next-Url" },
  };
  remember(varying);
  assert.equal(cachedLiveArticleSource("one", url, key), undefined);
  rememberLiveArticleSource("one", url, key, varying, undefined, true);
  assert.equal(cachedLiveArticleSource("one", url, key), varying);

  remember(page, "publisher_archive_meta_noarchive");
  assert.equal(cachedLiveArticleSource("one", url, key), undefined);
});
