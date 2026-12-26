import { test } from "node:test";
import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { parseFeed, parseOpml } from "../src/lib/server/feed-format.ts";
import { subscriptionUrl } from "../src/lib/server/feed-subscriptions.ts";

test("feed URLs accept copied links with invisible spacing or markup", () => {
  const url = "https://www.nettavisen.no/service/rich-rss";
  for (const input of [
    url,
    `\u200b${url}\u2060`,
    `<${url}>`,
    `[RSS](${url})`,
  ]) {
    assert.equal(subscriptionUrl(input), url);
  }
  for (const input of [
    "[feed](https://user:password@example.org/rss)",
    "<https://example.org:8443/rss>",
    "[feed](file:///etc/hosts)",
    `${url}\nhttps://example.org/rss`,
  ]) {
    assert.equal(subscriptionUrl(input), null);
  }
});

test("OPML imports nested subscriptions and skips duplicate and invalid URLs", () => {
  const list = parseOpml(
    Buffer.from(`
    <opml version="2.0"><body><outline text="News">
      <outline text="First feed" xmlUrl="https://example.org/rss#feeds"/>
      <outline title="Duplicate" xmlUrl="https://example.org/rss"/>
      <outline text="Tech"><outline title="Second feed" xmlurl="https://example.org/atom?format=xml&amp;language=en"/></outline>
      <outline text="Invalid" xmlUrl="file:///tmp/private"/>
      <outline text="Non-standard port" xmlUrl="https://example.org:8181/feed"/>
      <outline text="Website only" htmlUrl="https://example.org/"/>
    </outline></body></opml>`),
  );
  assert.deepEqual(list, {
    feeds: [
      { title: "First feed", url: "https://example.org/rss", folder: "News" },
      {
        title: "Second feed",
        folder: "News / Tech",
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

test("RSS preserves item identity, resolves links, and returns plain summaries", () => {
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
  assert.deepEqual(feed.entries, [
    {
      key: "entry-1",
      title: "A story",
      url: "https://example.org/story",
      discussionUrl: null,
      discussionCount: null,
      byline: null,
      topics: [],
      summary: "Plain description.",
      readerText: "",
      thumbnailUrl: null,
      publishedAt: "2026-11-21T08:00:00.000Z",
    },
  ]);
});

test("RSS decodes escaped punctuation in summaries and reader text", () => {
  const feed = parseFeed(
    Buffer.from(
      `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
      <item><link>/story</link>
        <description><![CDATA[Gadi Eisenkot had been tasked by Israel&#039;s president to form a new government after Israel&#039;s October election.]]></description>
        <content:encoded><![CDATA[<p>Israel&amp;#039;s election &mdash; R&amp;D</p><p>&amp;lt;example&amp;gt; &amp;notareference;</p>]]></content:encoded>
      </item>
    </channel></rss>`,
    ),
    "https://example.org/rss",
  );
  assert.equal(
    feed.entries[0].summary,
    "Gadi Eisenkot had been tasked by Israel's president to form a new government after Israel's October election.",
  );
  assert.equal(
    feed.entries[0].readerText,
    "Israel's election — R&D\n\n<example> &notareference;",
  );
});

test("Atom decodes HTML summaries and preserves literal plain text", () => {
  const feed = parseFeed(
    Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom">
      <entry><link href="/html"/><summary type="html">Israel&amp;#x27;s election</summary></entry>
      <entry><link href="/text"/><summary type="text">Use &amp;#039; for an apostrophe.</summary></entry>
    </feed>`),
    "https://example.org/atom",
  );
  assert.equal(feed.entries[0].summary, "Israel's election");
  assert.equal(feed.entries[1].summary, "Use &#039; for an apostrophe.");
});

test("feed discussion links use RSS comments and Atom replies metadata", () => {
  const rss = parseFeed(
    Buffer.from(`<rss><channel>
      <item><link>https://article.example/story</link><comments>/discussion?id=1&amp;sort=new</comments></item>
      <item><link>/unsafe</link><comments>javascript:alert(1)</comments></item>
      <item><link>/same</link><comments>/same</comments></item>
      <item><link>/no-comments</link><description>Comments</description></item>
    </channel></rss>`),
    "https://example.org/rss",
  );
  assert.deepEqual(
    rss.entries.map(({ discussionUrl }) => discussionUrl),
    ["https://example.org/discussion?id=1&sort=new", null, null, null],
  );
  const atom = parseFeed(
    Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom">
      <entry><link href="/story"/>
        <link rel="replies" type="application/atom+xml" href="/comments.xml"/>
        <link rel="replies" type="text/html" xml:base="/thread/" href="1"/>
      </entry>
      <entry><link href="/feed-only"/><link rel="replies" type="application/atom+xml" href="/comments.xml"/></entry>
    </feed>`),
    "https://example.org/atom",
  );
  assert.deepEqual(
    atom.entries.map(({ discussionUrl }) => discussionUrl),
    ["https://example.org/thread/1", null],
  );
});

test("feeds can provide an explicitly labeled discussion link in item HTML", () => {
  const atom = parseFeed(
    Buffer.from(`<feed xmlns="http://www.w3.org/2005/Atom">
      <entry><id>https://example.org/thread/42</id><link href="https://publisher.example/story"/>
        <content type="html"><![CDATA[
          <p>Article URL: <a href="https://publisher.example/story">Article</a></p>
          <p>Comments URL: <a href="/thread/42">https://example.org/thread/42</a></p>
        ]]></content>
      </entry>
      <entry><link href="/second"/>
        <summary type="html"><![CDATA[<a rel="nofollow replies" href="/thread/43">Join in</a>]]></summary>
        <link rel="replies" type="text/html" href="/official-thread/43"/>
      </entry>
      <entry><link href="/third"/><id>https://example.org/not-a-discussion</id>
        <summary type="html"><![CDATA[<p>Comments from <a href="/another-story">another story</a></p>]]></summary>
      </entry>
      <entry><link href="/fourth"/>
        <summary type="html"><![CDATA[<a href="javascript:alert(1)">Comments</a>]]></summary>
      </entry>
      <entry><link href="/fifth"/>
        <summary type="html"><![CDATA[<a href="/a">Comments</a> or <a href="/b">Discussion</a>]]></summary>
      </entry>
      <entry><link href="/sixth"/>
        <summary type="html"><![CDATA[<a rel="nofollow replies" href="/thread/44">Join in</a>]]></summary>
      </entry>
    </feed>`),
    "https://example.org/atom",
  );
  assert.deepEqual(
    atom.entries.map(({ discussionUrl }) => discussionUrl),
    [
      "https://example.org/thread/42",
      "https://example.org/official-thread/43",
      null,
      null,
      null,
      "https://example.org/thread/44",
    ],
  );
});

test("RSS thumbnails prefer Media RSS, then image enclosures and inline images", () => {
  const feed = parseFeed(
    Buffer.from(`
    <rss xmlns:m="http://search.yahoo.com/mrss/"><channel>
      <item><link>/stories/media</link>
        <m:group xml:base="https://pictures.example.org/">
          <m:thumbnail url="http://127.0.0.1/photo.jpg"/>
          <m:thumbnail url="preview.jpg"/>
          <m:content medium="image" url="full.jpg"/>
        </m:group>
        <enclosure type="image/jpeg" url="/enclosure.jpg"/>
      </item>
      <item><link>/stories/image</link><m:content type="image/webp" url="/media.webp"/></item>
      <item><link>/stories/enclosure</link>
        <enclosure type="audio/mpeg" url="/podcast.mp3"/>
        <enclosure type="image/jpeg" url="/enclosure.jpg"/>
      </item>
      <item><link>/stories/inline</link><description><![CDATA[
        <img src="photo.jpg" width="300" height="200"><p>Teaser</p>
      ]]></description></item>
      <item><link>/stories/no-image</link>
        <m:thumbnail url="https://example.org/favicon.png"/>
        <enclosure type="video/mp4" url="/video.mp4"/>
      </item>
    </channel></rss>`),
    "https://example.org/feed.xml",
  );
  assert.deepEqual(
    feed.entries.map(({ thumbnailUrl }) => thumbnailUrl),
    [
      "https://pictures.example.org/preview.jpg",
      "https://example.org/media.webp",
      "https://example.org/enclosure.jpg",
      "https://example.org/stories/photo.jpg",
      null,
    ],
  );
  assert.equal(feed.entries[3].summary, "Teaser");
});

test("Atom supports image enclosure links and inline XHTML images", () => {
  const feed = parseFeed(
    Buffer.from(`
    <feed xmlns="http://www.w3.org/2005/Atom" xml:base="https://example.org/">
      <entry><link href="story"/>
        <link rel="enclosure" type="image/jpeg" xml:base="/images/" href="photo.jpg"/>
      </entry>
      <entry><link href="second"/>
        <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">
          <img src="/inline.png" alt="An image"/><p>A second story.</p>
        </div></content>
      </entry>
    </feed>`),
    "https://feed.example.org/atom",
  );
  assert.deepEqual(
    feed.entries.map(({ thumbnailUrl }) => thumbnailUrl),
    ["https://example.org/images/photo.jpg", "https://example.org/inline.png"],
  );
});

test("retains feed-supplied reading text separately from the list summary", () => {
  const rss = parseFeed(
    Buffer.from(`
    <rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>
      <item><link>/story</link><description>Teaser</description>
        <content:encoded><![CDATA[<p>First <strong>paragraph</strong>.</p>
          <script>omit script</script><p>Second paragraph.</p>]]></content:encoded>
      </item>
      <item><link>/long</link><description>${"a".repeat(
        8500,
      )}</description></item>
    </channel></rss>`),
    "https://example.org/rss",
  );
  assert.equal(rss.entries[0].summary, "Teaser");
  assert.equal(
    rss.entries[0].readerText,
    "First paragraph.\n\nSecond paragraph.",
  );
  assert.equal(rss.entries[1].summary.length, 320);
  assert.equal(rss.entries[1].readerText.length, 8000);

  const atom = parseFeed(
    Buffer.from(`
    <feed xmlns="http://www.w3.org/2005/Atom">
      <entry><link href="/story"/><summary>Teaser</summary>
        <content type="xhtml"><div xmlns="http://www.w3.org/1999/xhtml">
          <p>Full feed text.</p><p>Another paragraph.</p></div></content>
      </entry>
      <entry><link href="/remote"/><summary>Local text.</summary>
        <content src="https://example.org/remote-content" type="text/html"/>
      </entry>
    </feed>`),
    "https://example.org/atom",
  );
  assert.equal(atom.entries[0].summary, "Teaser");
  assert.equal(
    atom.entries[0].readerText,
    "Full feed text.\n\nAnother paragraph.",
  );
  assert.equal(atom.entries[1].summary, "Local text.");
  assert.equal(atom.entries[1].readerText, "");
});

test("Atom resolves inherited XML bases and chooses alternate article links", () => {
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
  assert.equal(feed.entries[0].publishedAt, null);
  assert.equal(feed.entries[0].summary, "A summary");
});

test("Atom publisher metadata, byline inheritance, topics, and reply counts", () => {
  const feed = parseFeed(
    Buffer.from(
      `<feed xmlns="http://www.w3.org/2005/Atom" xmlns:thr="http://purl.org/syndication/thread/1.0"
        xml:base="https://publisher.example/">
      <title>Daily posts</title><subtitle type="html">Independent &lt;em&gt;news&lt;/em&gt;</subtitle>
      <link rel="self" href="/feed"/><link rel="alternate" href="/home"/><icon href="ignored.png">/icon.png</icon>
      <author><name>Feed author</name><email>private@example.org</email></author>
      <entry>
        <link href="/first"/><author><name>Ada</name></author><author><name>Grace</name></author>
        <source><author><name>Source author</name></author></source>
        <category term="systems" label="Computer systems"/><category term="systems" label="Computer systems"/>
        <category term="science"/><category term=""/>
        <published>2026-11-20T12:00:00Z</published><updated>2026-11-23T13:00:00Z</updated>
        <link rel="replies" type="application/atom+xml" thr:count="80" href="/comments.xml"/>
        <link rel="replies" type="text/html" thr:count="0" href="/discussion"/>
        <thr:total>100</thr:total>
      </entry>
      <entry><link href="/second"/><source><author><name>Source author</name></author></source>
        <updated>2026-11-23T13:00:00Z</updated>
        <link rel="replies" thr:count="-3" href="/thread"/><thr:total>24</thr:total>
      </entry>
      <entry><link href="/third"/><link rel="replies" thr:count="2147483648" href="/third-thread"/></entry>
    </feed>`,
    ),
    "https://publisher.example/feed",
  );
  assert.equal(feed.description, "Independent news");
  assert.equal(feed.websiteUrl, "https://publisher.example/home");
  assert.equal(feed.iconUrl, "https://publisher.example/icon.png");
  assert.deepEqual(
    feed.entries.map(({ byline }) => byline),
    ["Ada, Grace", "Source author", "Feed author"],
  );
  assert.deepEqual(feed.entries[0].topics, ["Computer systems", "science"]);
  assert.deepEqual(
    feed.entries.map(({ discussionCount }) => discussionCount),
    [0, 24, null],
  );
  assert.equal(feed.entries[0].publishedAt, "2026-11-20T12:00:00.000Z");
  assert.equal(feed.entries[1].publishedAt, null);
});

test("feeds reject DTDs and unrelated XML", () => {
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

test("discovery follows a feed directory and returns only readable feeds", async () => {
  const { validateFeed } = await import("../src/lib/server/feed-validation.ts");
  const origin = "https://publisher.test";
  const directory = `${origin}/rss/`;
  const feed = `${origin}/service/rich-rss`;
  const section = `${feed}?tag=news`;
  const redirectsTo = "https://cdn.publisher.test/current.xml";
  const html = "text/html; charset=utf-8";
  const xml = "application/rss+xml";
  const pages = new Map([
    [directory, [html, '<a href="/news/rss-feeds/story">RSS feeds</a>']],
    [
      `${origin}/news/rss-feeds/story`,
      [
        html,
        `
      <a href="/tag/rss">RSS tag</a><a href="${feed}">All stories</a>
      <a href="${section}">News</a><a href="/broken.xml">Broken feed</a>`,
      ],
    ],
    [feed, [xml, "<rss><channel><title>Publisher</title></channel></rss>"]],
    [
      section,
      [
        xml,
        "<rss><channel><title>Publisher</title></channel></rss>",
        redirectsTo,
      ],
    ],
    [`${origin}/broken.xml`, [xml, "<other/>"]],
  ]);
  const requested: string[] = [];
  const result = await validateFeed(
    directory,
    AbortSignal.timeout(5000),
    true,
    (url) => {
      requested.push(url);
      const [contentType, body, effective] = pages.get(url)!;
      return Promise.resolve({
        source: Buffer.from(body),
        url: effective ?? url,
        contentType,
        encoding: "identity",
        transferredBytes: 0,
        notModified: false,
        headers: {},
      });
    },
  );
  assert.deepEqual(result.feeds, [
    { url: feed, title: "All stories" },
    { url: section, title: "News" },
  ]);
  assert.equal(requested.length, 5);
});

test("OPML validation skips broken feeds and keeps the imported title and folder", async () => {
  const { validateOpmlFeeds } = await import(
    "../src/lib/server/feed-validation.ts"
  );
  const valid = {
    url: "https://publisher.test/feed",
    title: "Custom title",
    folder: "News / Tech",
  };
  const invalid = { url: "https://publisher.test/missing", title: "Missing" };
  const result = await validateOpmlFeeds(
    [invalid, valid],
    AbortSignal.timeout(5000),
    1,
    (url, _, discover) => {
      assert.equal(discover, false);
      return Promise.resolve(
        url === valid.url
          ? { feeds: [{ url, title: "Published title" }] }
          : { error: "The feed URL was not found." },
      );
    },
  );
  assert.deepEqual(result, {
    verified: [valid],
    issues: [{ ...invalid, error: "The feed URL was not found." }],
    unchecked: 0,
  });
});

test("concurrent OPML validation reserves remaining slots before fetching", async () => {
  const { validateOpmlFeeds } = await import(
    "../src/lib/server/feed-validation.ts"
  );
  const feeds = ["one", "two", "three", "four"].map((title) => ({
    title,
    url: "https://publisher.test/" + title,
  }));
  const calls: string[] = [];
  const result = await validateOpmlFeeds(
    feeds,
    new AbortController().signal,
    2,
    (url) => {
      calls.push(url);
      return Promise.resolve({ feeds: [{ url }] });
    },
  );
  assert.deepEqual(
    calls,
    feeds.slice(0, 2).map(({ url }) => url),
  );
  assert.deepEqual(result, {
    verified: feeds.slice(0, 2),
    issues: [],
    unchecked: 2,
  });
});
