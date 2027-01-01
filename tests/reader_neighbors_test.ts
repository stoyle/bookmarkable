import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

async function compilePage(
  path: string,
  dependencies: Record<string, string> = {},
) {
  const url = new URL(`../src/${path}`, import.meta.url);
  const source = await readFile(url, "utf8");
  const { js } = compile(source, {
    filename: path,
    generate: "server",
  });
  const code = js.code.replace(
    / from (["'])([^"']+)\1;/g,
    (_, _quote: string, name: string) => {
      const href =
        dependencies[name] ??
        (name.endsWith(".svelte")
          ? "data:text/javascript,export default function(){}"
          : import.meta.resolve(name));
      return ` from ${JSON.stringify(href)};`;
    },
  );
  return "data:text/javascript," + encodeURIComponent(code);
}

test("feed timestamps use the feed time zone and distinguish discovery from publication", async () => {
  const { default: FeedTimestamp } = await import(
    await compilePage("lib/FeedTimestamp.svelte")
  );
  const timestamp = "2026-06-15T22:07:00.000Z";
  for (const [published, text] of [
    [true, "16 Jun 2026, 00:07"],
    [false, "First seen 16 Jun 2026, 00:07"],
  ]) {
    const props = {
      value: published ? timestamp : new Date(timestamp),
      published,
      timeZone: "Europe/Oslo",
    };
    const html = render(FeedTimestamp, { props }).body;
    const time = new JSDOM(html).window.document.querySelector("time");
    assert.equal(time?.dateTime, timestamp);
    assert.equal(time?.textContent.trim(), text);
  }
});

test("reader paging preserves neighbor URLs and omits missing links", async () => {
  const { default: ReaderNeighbors } = await import(
    await compilePage("lib/ReaderNeighbors.svelte")
  );
  const documentFor = (props: {
    previous: string | null;
    next: string | null;
    mobile?: boolean;
    feed?: boolean;
  }) => new JSDOM(render(ReaderNeighbors, { props }).body).window.document;

  const article = documentFor({
    previous: "/read/first?from=%2F%3Fview%3Dqueue",
    next: "/read/last?from=%2F%3Fview%3Dqueue",
    mobile: true,
  });
  const links = [...article.querySelectorAll(".reader-neighbors-mobile a")];
  assert.deepEqual(
    links.map((link) => link.textContent.trim()),
    ["Previous", "Next"],
  );
  assert.deepEqual(
    links.map((link) => link.getAttribute("href")),
    [
      "/read/first?from=%2F%3Fview%3Dqueue",
      "/read/last?from=%2F%3Fview%3Dqueue",
    ],
  );

  const feed = documentFor({
    previous: null,
    next: "/feeds/read/next?view=unread",
    mobile: true,
    feed: true,
  });
  assert.equal(feed.querySelectorAll("a").length, 1);
  assert.equal(
    feed.querySelector("a")?.getAttribute("aria-label"),
    "Next unread feed item",
  );
  assert.equal(
    documentFor({ previous: null, next: null }).querySelector("nav"),
    null,
  );
});

test("feed paging keeps full Proxied and Direct articles open and preserves excerpts", async () => {
  const noop = (names: string[]) =>
    "data:text/javascript," +
    encodeURIComponent(
      names.map((name) => `export function ${name}(){}`).join("\n"),
    );
  const { default: FeedReader } = await import(
    await compilePage("routes/feeds/read/[id]/+page.svelte", {
      "#lib/ReaderNeighbors.svelte": await compilePage(
        "lib/ReaderNeighbors.svelte",
      ),
      "#lib/reader-navigation-transition.ts": noop(["animateReaderNeighbors"]),
      "$app/forms": noop(["enhance"]),
      "$app/navigation": noop(["goto", "invalidate"]),
    })
  );
  const context = "?view=read&listAt=123&assets=proxied";
  const data = {
    item: {
      id: "current",
      previous_id: "previous",
      next_id: "next",
      title: "Current item",
      feed_title: "Example feed",
      displayed_at: new Date(0),
      url: "https://example.org/current",
      summary: "Feed excerpt",
    },
    context,
    assetMode: "proxied",
    style: "original",
    fullArticle: true,
    resume: true,
  };
  for (const mode of ["proxied", "direct", "private"]) {
    const context = `?view=read&listAt=123&assets=${mode}`;
    for (const fullArticle of [true, false]) {
      const { body } = render(FeedReader, {
        props: {
          data: {
            ...data,
            assetMode: mode,
            style: mode === "private" ? "reader" : "original",
            context,
            fullArticle,
          },
        },
      });
      const document = JSDOM.fragment(body);
      const suffix = fullArticle && mode !== "private" ? "&article=1" : "";
      assert.deepEqual(
        [...document.querySelectorAll(".reader-neighbors a")].map((link) =>
          link.getAttribute("href"),
        ),
        ["previous", "next", "previous", "next"].map(
          (id) => `/feeds/read/${id}${context}${suffix}`,
        ),
      );
    }
  }
  const excerpt = JSDOM.fragment(
    render(FeedReader, {
      props: { data: { ...data, fullArticle: false } },
    }).body,
  );
  assert.equal(
    excerpt.querySelector('a[aria-keyshortcuts="F"]')?.getAttribute("href"),
    `/feeds/read/current${context}&resume=1&article=1`,
  );
});

test("YouTube reader never embeds on initial render and respects private mode", async () => {
  const { default: Video } = await import(
    await compilePage("lib/YouTubeReader.svelte", {
      "./youtube.ts": import.meta.resolve("../src/lib/youtube.ts"),
    })
  );
  for (const privateMode of [false, true]) {
    const props = {
      video: "Example0001",
      title: "Garden",
      privateMode,
      saved: false,
    };
    const ui = JSDOM.fragment(render(Video, { props }).body);
    assert.equal(ui.querySelector("iframe, img, script, link"), null);
    assert.equal(ui.textContent?.includes("Load YouTube player"), !privateMode);
    assert.equal(
      ui.querySelector("a")?.getAttribute("href"),
      "https://www.youtube.com/watch?v=Example0001",
    );
    assert.equal(ui.querySelector("form, textarea"), null);
    assert.match(ui.querySelector("a")?.textContent ?? "", /Watch on YouTube/);
    assert.match(
      ui.querySelector("details")?.textContent ?? "",
      /Show transcript/,
    );
    const saved = JSDOM.fragment(
      render(Video, { props: { ...props, saved: true } }).body,
    );
    assert.equal(saved.querySelector("h2")?.textContent, "Saved transcript");
  }
});
