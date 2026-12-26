import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { parseDomainFeed } from "../src/lib/server/domain-feeds.ts";
import { domainPolicy } from "../src/lib/server/publisher-domains.ts";
import {
  filterDirectReader,
  filterDirectSnapshot,
} from "../src/lib/server/direct-assets.ts";
import {
  preferredReaderAssets,
  preferredTrackerFiltering,
  saveReaderPreferences,
  snapshotAssetPolicy,
} from "../src/lib/server/reader-assets.ts";
import { proxyOriginalSnapshot } from "../src/lib/server/proxied-snapshot.ts";
import {
  fetchPublicPage,
  fetchPublicRaster,
  PublicDownloadError,
} from "../src/lib/server/public-url.ts";

const trackers = parseDomainFeed(
  "# list\r\n TRACKER.EXAMPLE. \r\nhttps://bad.example\n*.invalid.example",
);
const threats = parseDomainFeed("threat.example");
const allowed = new Set(["ok.tracker.example"]);
const filtered = domainPolicy(trackers, threats, allowed, true, "test:on");
const unfiltered = domainPolicy(trackers, threats, allowed, false, "test:off");

test("tracker filtering defaults to on and stays independent of reader mode", () => {
  const values = new Map<string, string>();
  const cookies = {
    get: (name: string) => values.get(name),
    set: (name: string, value: string) => values.set(name, value),
    delete: (name: string) => values.delete(name),
  };
  assert.equal(preferredTrackerFiltering(cookies), true);
  const setting = new FormData();
  setting.set("filter", "off");
  assert.equal(saveReaderPreferences(cookies, setting), true);
  const mode = new FormData();
  mode.set("mode", "direct");
  assert.equal(saveReaderPreferences(cookies, mode), true);
  assert.equal(preferredReaderAssets(cookies), "direct");
  assert.equal(preferredTrackerFiltering(cookies), false);
});

test("Proxied Original reports blocked asset hosts without calling its loaders", async () => {
  const reject = () => {
    assert.fail("The asset loader should be skipped");
  };
  let calls = 0;
  const loader = () => {
    calls++;
    return reject();
  };
  const result = await proxyOriginalSnapshot(
    '<!doctype html><html><head><link rel="stylesheet" href="https://tracker.example/a.css"></head><body><img src="https://threat.example/pixel"></body></html>',
    "https://news.example/",
    AbortSignal.timeout(1000),
    { image: loader, stylesheet: loader, font: loader },
    filtered,
  );
  assert.equal(calls, 0);
  const notice = JSDOM.fragment(result.html).querySelector(
    ".bookmarkable-asset-notice",
  );
  assert.equal(notice?.querySelector("details")?.open, false);
  assert.match(
    notice?.textContent ?? "",
    /tracker\.example — .*tracker filter/,
  );
  assert.match(
    notice?.textContent ?? "",
    /threat\.example — .*security filter/,
  );
});

test("Proxied Original explains publisher robots restrictions on resources", async () => {
  const result = await proxyOriginalSnapshot(
    '<img src="https://static.example/story/photo.jpg">',
    "https://news.example/story",
    AbortSignal.timeout(1000),
    {
      image: () =>
        Promise.reject(
          new PublicDownloadError(
            "robots_disallowed",
            "Publisher rules denied the request.",
            "static.example",
          ),
        ),
      stylesheet: () => assert.fail("Unexpected stylesheet request"),
      font: () => assert.fail("Unexpected font request"),
    },
    filtered,
  );
  const notice = JSDOM.fragment(result.html).querySelector(
    ".bookmarkable-asset-notice",
  );
  assert.match(
    notice?.querySelector("p")?.textContent ?? "",
    /publisher’s robots\.txt rules/,
  );
  assert.match(
    notice?.querySelector("details")?.textContent ?? "",
    /static\.example/,
  );
});

test("domain filters match full DNS labels and keep threat blocking independent", async () => {
  assert.deepEqual([...trackers], ["tracker.example"]);
  assert.equal(
    filtered.block("ASSET.Tracker.Example.", true),
    "tracker_domain",
  );
  assert.equal(filtered.block("nottracker.example", true), null);
  assert.equal(filtered.block("tracker.example", false), null);
  assert.equal(filtered.block("ok.tracker.example", true), null);
  assert.equal(
    filtered.block("child.ok.tracker.example", true),
    "tracker_domain",
  );
  assert.equal(unfiltered.block("tracker.example", true), null);
  await assert.rejects(
    fetchPublicRaster(
      "https://asset.tracker.example/img",
      1024,
      undefined,
      filtered,
    ),
    { code: "tracker_domain", hostname: "asset.tracker.example" },
  );
  await assert.rejects(
    fetchPublicPage("https://threat.example/story", undefined, unfiltered),
    { code: "threat_domain", hostname: "threat.example" },
  );
  await assert.rejects(
    fetchPublicPage("https://news.example/story", undefined, {
      ...filtered,
      fetchAllowed: false,
    }),
    { code: "threat_feed_unavailable" },
  );
});

test("Direct Original strips listed assets and restricts nested fetches to identified origins", () => {
  const result = filterDirectSnapshot(
    `<!doctype html><html><head><base href="https://news.example/story">
    <link rel="stylesheet" href="https://styles.example/story.css">
    <link rel="stylesheet" href="https://tracker.example/tracker.css">
    <style>@import "https://tracker.example/other.css"; @font-face { font-family: Reader; src: url(https://font.example/type.woff2) }</style>
    </head><body><img src="https://tracker.example/pixel" srcset="https://tracker.example/large 2x, /photo 1x">
    <div style="background: url(https://threat.example/background)"></div></body></html>`,
    "https://news.example/story",
    filtered,
  );
  const document = new JSDOM(result.html).window.document;
  assert.deepEqual(
    [...document.querySelectorAll("link")].map((tag) =>
      tag.getAttribute("href"),
    ),
    ["https://styles.example/story.css"],
  );
  assert.equal(document.querySelector("img")?.getAttribute("src"), null);
  assert.equal(
    document.querySelector("img")?.getAttribute("srcset"),
    "https://news.example/photo 1x",
  );
  assert.doesNotMatch(
    document.querySelector("style")?.textContent ?? "",
    /tracker/,
  );
  assert.equal(
    document.body.firstElementChild?.className,
    "bookmarkable-asset-notice",
  );
  const csp = snapshotAssetPolicy("direct", "test", result.sources);
  assert.match(csp, /img-src data: https:\/\/news\.example;/);
  assert.match(csp, /style-src 'unsafe-inline' https:\/\/styles\.example;/);
  assert.match(csp, /font-src data: https:\/\/font\.example;/);
  assert.doesNotMatch(csp, /tracker\.example|threat\.example/);
});

test("Direct Reader removes listed image sources and leaves allowed images", () => {
  const result = filterDirectReader(
    '<img src="https://tracker.example/pixel"><img src="https://news.example/photo">',
    "https://news.example",
    filtered,
  );
  assert.doesNotMatch(result.html, /tracker\.example/);
  assert.match(result.html, /news\.example\/photo/);
  assert.deepEqual(result.blocked, [
    {
      hostname: "tracker.example",
      reason: "tracker_domain",
    },
  ]);
});

test("Direct preserves commas in responsive image URLs while blocking listed candidates", () => {
  const source = "https://news.example/story";
  const result = filterDirectSnapshot(
    `<picture><source srcset="/wide?fit=1440,810 1440w, https://tracker.example/t?fit=2,2 2w">
    <img src="/photo" srcset="/photo?fit=720,480 720w, /photo?fit=360,240 360w"></picture>
    <img srcset="/one, /two 2x">`,
    source,
    filtered,
  );
  const root = JSDOM.fragment(result.html);
  assert.equal(
    root.querySelector("source")?.getAttribute("srcset"),
    "https://news.example/wide?fit=1440,810 1440w",
  );
  const [photo, simple] = root.querySelectorAll("img");
  assert.equal(
    photo.getAttribute("srcset"),
    "https://news.example/photo?fit=720,480 720w, https://news.example/photo?fit=360,240 360w",
  );
  assert.equal(
    simple.getAttribute("srcset"),
    "https://news.example/one, https://news.example/two 2x",
  );
  assert.deepEqual([...result.sources.image], ["https://news.example"]);
});
