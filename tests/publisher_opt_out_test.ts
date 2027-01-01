import { test } from "node:test";
import type { ReaderAssets } from "../src/lib/reader-assets.ts";
import { liveArticleHandler } from "../src/lib/server/live-article.ts";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { EventEmitter } from "node:events";
import https from "node:https";
import { Readable } from "node:stream";
import {
  extractArticle,
  extractLiveArticle,
  extractLiveOriginalArticle,
  extractOriginalArticle,
} from "../src/lib/server/article.ts";
import { createFeedDocumentCache } from "../src/lib/server/feed-document-cache.ts";
import { archiveDirectiveInHeaders } from "../src/lib/server/archive-directives.ts";
import {
  readBookmarkMetadata,
  readLinkPreview,
} from "../src/lib/server/link-preview.ts";
import { domainPolicy } from "../src/lib/server/publisher-domains.ts";
import {
  fetchLivePublicPage,
  fetchPublicPage,
  PublicDownloadError,
} from "../src/lib/server/public-url.ts";
import { feedArticleFailure } from "../src/lib/server/feed-article.ts";
import {
  canRetryLiveArticle,
  allowsLiveArticle,
} from "../src/lib/publisher-capture-notice.ts";
import { parseRobots } from "../src/lib/server/robots.ts";

test("reader offers the original instead of retrying a publisher restriction", () => {
  const failure = (code: string) =>
    feedArticleFailure(new PublicDownloadError(code, "test"), "unavailable");
  const original = failure("publisher_no_transform");
  assert.equal(original.publisherRestriction, "publisher_no_transform");
  assert.match(original.error, /Open the original/);
  assert.equal(canRetryLiveArticle(original.publisherRestriction), false);
  assert.equal(
    canRetryLiveArticle(failure("robots_disallowed").publisherRestriction),
    false,
  );
  assert.equal(
    canRetryLiveArticle(failure("robots_unavailable").publisherRestriction),
    true,
  );
  assert.equal(
    canRetryLiveArticle(failure("timeout").publisherRestriction),
    true,
  );
});

test("robots rules merge matching groups and compare paths and queries", () => {
  const allowed = parseRobots(`
    User-agent: *
    Disallow: /
    User-agent: bookmarkable
    Disallow: /private
    Allow: /private/public$
    Disallow: /*?secret=*
    User-agent: Bookmarkable
    Disallow: /caf%C3%A9
    Disallow: /K
    Disallow: /same
    Allow: /same
    User-agent: Another
    Disallow: /ordinary
  `);
  for (const [path, expected] of [
    ["/ordinary", true],
    ["/private/public", true],
    ["/private/public?show=1", false],
    ["/private/thing", false],
    ["/ordinary?secret=1", false],
    ["/café", false],
    ["/K", false],
    ["/s%61me", true],
  ] as const) {
    assert.equal(allowed(new URL(path, "https://example.org")), expected, path);
  }
  assert.equal(
    parseRobots("User-agent: *\nDisallow: /")(new URL("https://example.org")),
    false,
  );
});

test("publisher opt-outs apply to subdomains even on the security allowlist", () => {
  const policy = domainPolicy(
    new Set(),
    new Set(),
    new Set(["news.example.org"]),
    false,
    "test",
    true,
    new Set(["example.org"]),
  );
  assert.equal(policy.block("News.Example.org.", false), "publisher_opt_out");
  assert.equal(policy.block("example.org", true), "publisher_opt_out");
  assert.equal(policy.block("otherexample.org", false), null);
});

test("known reading service restrictions supplement the wildcard group", () => {
  const rules = `
    User-agent: *
    Disallow: /default-private
    User-agent: Instapaper
    Disallow: /articles/
    Allow: /articles/free/
    User-agent: PocketParser
    Disallow: /articles/free/member/
    User-agent: Readwise
    Allow: /default-private/
    Allow: /articles/
    User-agent: wallabag
    Disallow: /archive/
    User-agent: UnrelatedBot
    Disallow: /ordinary
  `;
  const allows = parseRobots(rules);
  for (const [path, expected] of [
    ["/default-private/news", false],
    ["/articles/story", false],
    ["/articles/free/story", true],
    ["/articles/free/member/story", false],
    ["/archive/story", false],
    ["/ordinary", true],
  ] as const) {
    assert.equal(allows(new URL(path, "https://example.org")), expected, path);
  }
  const own = parseRobots(rules + "\nUser-agent: Bookmarkable\nAllow: /");
  assert.equal(own(new URL("https://example.org/articles/story")), true);
});

test("article and preview extraction honor publisher archive directives", () => {
  assert.equal(
    archiveDirectiveInHeaders([
      "X-Robots-Tag",
      "googlebot: noarchive, nocache",
    ]),
    undefined,
  );
  assert.equal(
    archiveDirectiveInHeaders([
      "X-Robots-Tag",
      "googlebot: noarchive",
      "x-robots-tag",
      "Instapaper: noindex, nocache",
    ]),
    "nocache",
  );
  const page = {
    source: Buffer.from(
      '<meta name="Readwise" content="noarchive"><article>Example</article>',
    ),
    url: "https://example.org/article",
    contentType: "text/html",
  };
  for (const extract of [
    extractArticle,
    extractOriginalArticle,
    readLinkPreview,
  ]) {
    assert.throws(() => extract(page), {
      code: "publisher_archive_meta_noarchive",
    });
  }
});

test("archive opt-outs in the page body block storage but allow live reading", () => {
  for (const [name, directive] of [
    ["robots", "noarchive"],
    ["Bookmarkable", "nocache"],
  ]) {
    const page = {
      source: Buffer.from(
        `<html><head><title>News</title></head><body><article><p>${"Readable article text. ".repeat(
          30,
        )}</p></article>
          <meta name="${name}" content="${directive}"></body></html>`,
      ),
      url: "https://example.org/article",
      contentType: "text/html",
    };
    const code = `publisher_archive_meta_${directive}`;
    for (const extract of [
      extractArticle,
      extractOriginalArticle,
      readLinkPreview,
    ]) {
      assert.throws(() => extract(page), { code });
    }
    assert.equal(extractLiveArticle(page).pageTitle, "News");
    assert.equal(extractLiveOriginalArticle(page).pageTitle, "News");
    assert.equal(extractLiveArticle(page).archiveRestriction, code);
    assert.equal(extractLiveOriginalArticle(page).archiveRestriction, code);
  }
});

test("unrestricted live articles can include images when requested", () => {
  const page = {
    source: Buffer.from(
      `<html lang="nb"><article><h1>News</h1><p>${"Readable text. ".repeat(
        30,
      )}</p>
      <p lang="en">An English quotation.</p><img src="/photo.jpg" alt="Photo">
      <script>alert(1)</script></article></html>`,
    ),
    url: "https://example.org/news",
    contentType: "text/html",
  };
  assert.doesNotMatch(extractLiveArticle(page).html, /<img/);
  const article = extractLiveArticle(page, true);
  assert.equal(article.language, "nb");
  assert.match(article.html, /<p lang="en">An English quotation/);
  assert.equal(article.html, extractArticle(page).html);
  assert.equal(
    extractLiveOriginalArticle(page).html,
    extractOriginalArticle(page),
  );
  assert.match(article.html, /<img[^>]+no-referrer/);
  assert.doesNotMatch(article.html, /<script/);
  assert.deepEqual(article.readerImages, ["https://example.org/photo.jpg"]);
});

test("archive restrictions preserve live rendering without allowing a saved copy", () => {
  for (const directive of ["noarchive", "nocache"]) {
    const page = {
      source: Buffer.from(
        `<meta name="robots" content="${directive}"><article><h1>News</h1>
           <p>This is the live article. It is long enough to extract and to check how the live reader treats inline publisher resources.</p>
           <img src="https://example.org/photo.png"><script>window.injected = true</script></article>`,
      ),
      url: "https://example.org/article",
      contentType: "text/html",
    };
    const result = extractLiveArticle(page);
    assert.match(result.html, /This is the live article/);
    assert.equal(result.pageTitle, undefined);
    assert.equal(
      result.archiveRestriction,
      `publisher_archive_meta_${directive}`,
    );
    assert.doesNotMatch(result.html, /<img|<script|photo.png/);
    assert.throws(() => extractArticle(page), {
      code: result.archiveRestriction,
    });
    assert.throws(() => extractOriginalArticle(page), {
      code: result.archiveRestriction,
    });
    const reader = extractLiveArticle(page, true);
    assert.match(reader.html, /<img[^>]+photo\.png/);
    assert.doesNotMatch(reader.html, /<script/);
    const original = extractLiveOriginalArticle(page);
    assert.equal(original.archiveRestriction, result.archiveRestriction);
    assert.match(original.html ?? "", /<img[^>]+photo\.png/);
    assert.doesNotMatch(original.html ?? "", /<script/);
    assert.deepEqual(Object.keys(result).sort(), [
      "archiveRestriction",
      "byline",
      "html",
      "language",
      "pageTitle",
      "readerImages",
      "title",
    ]);
  }
  for (const code of [
    "publisher_archive_meta_noarchive",
    "publisher_archive_header_nocache",
    "publisher_archive_no_store",
    "publisher_archive_blocked",
  ])
    assert.equal(allowsLiveArticle(code), true);
  for (const code of [
    "robots_disallowed",
    "robots_unavailable",
    "publisher_opt_out",
    "http_403",
    "publisher_verification",
    "threat_domain",
  ])
    assert.equal(allowsLiveArticle(code), false);
});

test("publisher downloads check redirect destinations and handle missing or unavailable robots files", async () => {
  const requests: string[] = [];
  const original = https.request;
  https.request = ((
    options: { path: string; headers: { host: string; "user-agent": string } },
    respond: (response: Readable) => void,
  ) => {
    const { path, headers } = options;
    assert.match(headers["user-agent"], /^Bookmarkable\//);
    requests.push(headers.host + path);
    const htmlFallback = ["93.184.216.41", "93.184.216.42"].includes(
      headers.host,
    );
    const jsonRobots =
      path === "/robots.txt" &&
      ["93.184.216.43", "93.184.216.44"].includes(headers.host);
    const response = Readable.from([
      Buffer.from(
        htmlFallback
          ? "<!doctype html><html><head><title>Publisher homepage</title></head><body>Hello</body></html>"
          : jsonRobots
            ? headers.host === "93.184.216.43"
              ? '{"error":"not found"}'
              : "User-agent: Bookmarkable\nDisallow: /"
            : headers.host === "93.184.216.43"
              ? "<!doctype html><title>Publisher homepage</title>"
              : path === "/notes.md"
                ? "# Notes\n\nA **Markdown** document."
                : headers.host === "93.184.216.35"
                  ? "User-agent: Instapaper\nDisallow: /private"
                  : ["93.184.216.37", "93.184.216.38"].includes(headers.host) &&
                      path === "/article"
                    ? '<article><h1>Article</h1><p>A publicly available article can be saved to the library even when the server asks HTTP caches to avoid retaining its response.</p><img src="/photo.jpg"></article>'
                    : "",
      ),
    ]);
    const fields = htmlFallback
      ? {
          statusCode: 200,
          headers: {
            "content-type": "text/html; charset=utf-8",
            ...(headers.host === "93.184.216.42"
              ? { "cf-mitigated": "challenge" }
              : {}),
          },
        }
      : jsonRobots
        ? { statusCode: 200, headers: { "content-type": "application/json" } }
        : headers.host === "93.184.216.43"
          ? { statusCode: 200, headers: { "content-type": "text/html" } }
          : path === "/source"
            ? {
                statusCode: 302,
                headers: { location: "https://93.184.216.35/private" },
              }
            : path === "/notes.md"
              ? { statusCode: 200, headers: { "content-type": "text/plain" } }
              : headers.host === "93.184.216.36"
                ? { statusCode: 503, headers: {} }
                : headers.host === "93.184.216.37"
                  ? path === "/robots.txt"
                    ? { statusCode: 410, headers: {} }
                    : {
                        statusCode: 200,
                        headers: {
                          "content-type": "text/html",
                          "cache-control": "max-age=300",
                        },
                        rawHeaders: ["X-Robots-Tag", "Bookmarkable: noarchive"],
                      }
                  : [
                        "93.184.216.38",
                        "93.184.216.39",
                        "93.184.216.40",
                      ].includes(headers.host)
                    ? path === "/robots.txt"
                      ? { statusCode: 404, headers: {} }
                      : {
                          statusCode: 200,
                          headers: {
                            "content-type": "text/html",
                            "cache-control":
                              headers.host === "93.184.216.39"
                                ? "no-store, no-transform"
                                : "no-store",
                            ...(headers.host === "93.184.216.40"
                              ? { "cf-mitigated": "challenge" }
                              : {}),
                          },
                        }
                    : {
                        statusCode: 200,
                        headers: { "content-type": "text/plain" },
                      };
    Object.assign(response, { rawHeaders: [] }, fields);
    return Object.assign(new EventEmitter(), {
      end: () => respond(response),
    });
  }) as typeof https.request;
  try {
    await assert.rejects(
      () => fetchPublicPage("https://93.184.216.34/source"),
      (error) =>
        error instanceof PublicDownloadError &&
        error.code === "robots_disallowed",
    );
    assert.deepEqual(requests, [
      "93.184.216.34/robots.txt",
      "93.184.216.34/source",
      "93.184.216.35/robots.txt",
    ]);
    requests.length = 0;
    await assert.rejects(
      () => fetchPublicPage("https://93.184.216.36/article"),
      { code: "robots_unavailable" },
    );
    await assert.rejects(
      () => fetchPublicPage("https://93.184.216.37/article"),
      { code: "publisher_archive_header_noarchive" },
    );
    assert.deepEqual(requests, [
      "93.184.216.36/robots.txt",
      "93.184.216.37/robots.txt",
      "93.184.216.37/article",
    ]);
    await fetchLivePublicPage("https://93.184.216.37/article");
    const uncached = await fetchPublicPage("https://93.184.216.38/article");
    assert.equal(uncached.headers["cache-control"], "no-store");
    assert.match(extractArticle(uncached).html, /publicly available article/);
    await fetchLivePublicPage("https://93.184.216.38/article");
    const id = "4b5ad462-5645-4c80-a956-45b06ff3a0dd";
    const url = new URL(`https://bookmarkable.test/read/${id}/live`);
    const event = {
      url,
      params: { id },
      locals: { account: { id: "test-account" } },
      cookies: { get: () => undefined },
      request: new Request(url, {
        method: "POST",
        headers: { origin: url.origin },
      }),
    };
    const read = async (
      mode: ReaderAssets,
      host = "93.184.216.38",
      path = "/article",
    ) => {
      const handler = liveArticleHandler(
        () => Promise.resolve({ url: `https://${host}${path}` }),
        () => mode,
      );
      const response = await handler(event);
      assert.equal(response.status, 200);
      return await response.json();
    };
    const privateArticle = await read("private");
    const directArticle = await read("direct");
    const proxiedArticle = await read("proxied");
    assert.doesNotMatch(privateArticle.html, /<img/);
    assert.match(
      directArticle.html,
      /src="https:\/\/93\.184\.216\.38\/photo\.jpg"/,
    );
    assert.ok(proxiedArticle.html.includes(`src="/read/${id}/image/0?token=`));
    assert.equal(directArticle.revision, privateArticle.revision);
    assert.equal(proxiedArticle.cacheUntil, 0);
    const markdown = await read("proxied", undefined, "/notes.md");
    assert.equal(markdown.title, "Notes");
    assert.equal(markdown.hasOriginalLayout, false);
    assert.match(markdown.html, /<strong>Markdown<\/strong>/);
    assert.equal(
      readLinkPreview(await fetchPublicPage("https://93.184.216.38/notes.md"))
        .title,
      "Notes",
    );
    const restrictedArticle = await read("direct", "93.184.216.37");
    assert.equal(
      restrictedArticle.restriction,
      "publisher_archive_header_noarchive",
    );
    assert.match(restrictedArticle.html, /<img[^>]+photo\.jpg/);
    assert.equal(restrictedArticle.cacheUntil, 0);
    assert.equal(restrictedArticle.revision, undefined);
    const documents = createFeedDocumentCache();
    for (const kind of ["reader", "original"] as const) {
      requests.length = 0;
      for (let i = 0; i < 2; i++) {
        const document = await documents.get(
          "test-account",
          "https://93.184.216.37/article",
          kind,
          new AbortController().signal,
        );
        assert.match(document.html, /<img[^>]+photo\.jpg/);
        assert.equal(
          document.archiveRestriction,
          restrictedArticle.restriction,
        );
      }
      assert.equal(
        requests.filter((path) => path.endsWith("/article")).length,
        2,
      );
    }

    await assert.rejects(
      () => fetchLivePublicPage("https://93.184.216.39/article"),
      { code: "publisher_no_transform" },
    );
    await assert.rejects(
      () => fetchLivePublicPage("https://93.184.216.40/article"),
      { code: "publisher_verification" },
    );
    await assert.rejects(
      () => fetchLivePublicPage("https://93.184.216.34/source"),
      { code: "robots_disallowed" },
    );
    await assert.rejects(
      () => fetchLivePublicPage("https://93.184.216.36/article"),
      { code: "robots_unavailable" },
    );
    const fallback = await fetchPublicPage("https://93.184.216.41/");
    assert.equal(readLinkPreview(fallback).title, "Publisher homepage");
    await assert.rejects(() => fetchPublicPage("https://93.184.216.42/"), {
      code: "robots_unavailable",
    });
    assert.deepEqual(requests.slice(-3), [
      "93.184.216.41/robots.txt",
      "93.184.216.41/",
      "93.184.216.42/robots.txt",
    ]);
    assert.equal(
      readLinkPreview(await fetchPublicPage("https://93.184.216.43/")).title,
      "Publisher homepage",
    );
    await assert.rejects(() => fetchPublicPage("https://93.184.216.44/"), {
      code: "robots_disallowed",
    });
  } finally {
    https.request = original;
  }
});

test("restricted articles cannot be captured or opened via live fallbacks", () => {
  const page = {
    url: "https://example.org/story",
    contentType: "text/html",
    source: Buffer.from(`<html><head><title>News</title></head><body>
      <article><p>${"Subscriber text. ".repeat(40)}</p></article>
      <script type="application/ld+json">
        {"@type":"NewsArticle","isAccessibleForFree":false}
      </script></body></html>`),
  };
  for (const extract of [
    extractArticle,
    extractLiveArticle,
    extractOriginalArticle,
    extractLiveOriginalArticle,
    readLinkPreview,
    readBookmarkMetadata,
  ]) {
    assert.throws(
      () => extract(page),
      { code: "publisher_subscription" },
      extract.name,
    );
  }
  assert.equal(allowsLiveArticle("publisher_subscription"), false);
});
