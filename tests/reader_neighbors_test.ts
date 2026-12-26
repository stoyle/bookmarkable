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

test("paging from a full feed article links to each neighbor's excerpt", async () => {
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
  const { body } = render(FeedReader, { props: { data } });
  const document = JSDOM.fragment(body);
  assert.deepEqual(
    [...document.querySelectorAll(".reader-neighbors a")].map((link) =>
      link.getAttribute("href"),
    ),
    [
      `/feeds/read/previous${context}`,
      `/feeds/read/next${context}`,
      `/feeds/read/previous${context}`,
      `/feeds/read/next${context}`,
    ],
  );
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
