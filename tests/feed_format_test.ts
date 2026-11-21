import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { parseFeed, parseOpml } from "../src/lib/server/feed-format.ts";

Deno.test("OPML imports nested subscriptions and skips duplicate and invalid URLs", () => {
  const list = parseOpml(Buffer.from(`
    <opml version="2.0"><body><outline text="News">
      <outline text="First feed" xmlUrl="https://example.org/rss#feeds"/>
      <outline title="Duplicate" xmlUrl="https://example.org/rss"/>
      <outline title="Second feed" xmlurl="https://example.org/atom?format=xml&amp;language=en"/>
      <outline text="Invalid" xmlUrl="file:///tmp/private"/>
      <outline text="Non-standard port" xmlUrl="https://example.org:8181/feed"/>
      <outline text="Website only" htmlUrl="https://example.org/"/>
    </outline></body></opml>`));
  assert.deepEqual(list, {
    feeds: [
      { title: "First feed", url: "https://example.org/rss" },
      {
        title: "Second feed",
        url: "https://example.org/atom?format=xml&language=en",
      },
    ],
    repeated: 1,
    invalid: 2,
  });
  assert.throws(() => parseOpml(Buffer.from("<rss/>")), /OPML/);
  assert.throws(
    () => parseOpml(Buffer.from("<!DOCTYPE opml><opml><body/></opml>")),
    /document types/,
  );
});

Deno.test("RSS preserves item identity, resolves links, and returns plain summaries", () => {
  const feed = parseFeed(
    Buffer.from(`
    <rss version="2.0"><channel><title>Daily news</title>
      <item><guid isPermaLink="false">entry-1</guid><title>A story</title><link>/story</link>
        <description><![CDATA[<p>Plain <b>description</b>.</p>]]></description>
        <pubDate>Sat, 21 Nov 2026 08:00:00 GMT</pubDate></item>
      <item><guid>entry-1</guid><link>/duplicate</link></item>
      <item><link>javascript:alert(1)</link></item>
    </channel></rss>`),
    "https://example.org/feed.xml",
  );
  assert.equal(feed.title, "Daily news");
  assert.deepEqual(feed.entries, [{
    key: "entry-1",
    title: "A story",
    url: "https://example.org/story",
    summary: "Plain description.",
    publishedAt: "2026-11-21T08:00:00.000Z",
  }]);
});

Deno.test("Atom resolves inherited XML bases and chooses alternate article links", () => {
  const feed = parseFeed(
    Buffer.from(`
    <feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://example.org/news/">
      <title>News</title><entry xml:base="2026/"><id>tag:example.org,2026:entry</id>
        <link rel="enclosure" href="audio.mp3"/><link rel="alternate" href="story"/>
        <title>Story</title><updated>2026-11-21T10:00:00+01:00</updated>
        <summary type="html">A &lt;i&gt;summary&lt;/i&gt;</summary>
      </entry>
    </feed>`),
    "https://example.net/feeds.xml",
  );
  assert.equal(feed.entries[0].url, "https://example.org/news/2026/story");
  assert.equal(feed.entries[0].publishedAt, "2026-11-21T09:00:00.000Z");
  assert.equal(feed.entries[0].summary, "A summary");
});

Deno.test("feeds reject DTDs and unrelated XML", () => {
  assert.throws(
    () =>
      parseFeed(
        Buffer.from('<!DOCTYPE rss [<!ENTITY example "text">]><rss/>'),
        "https://example.org",
      ),
    /document types/,
  );
  assert.throws(
    () => parseFeed(Buffer.from("<html/>"), "https://example.org"),
    /RSS or Atom/,
  );
});
