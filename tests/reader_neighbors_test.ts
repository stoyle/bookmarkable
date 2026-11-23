import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

Deno.test("reader paging preserves neighbor URLs and omits missing links", async () => {
  const source = await Deno.readTextFile(
    new URL("../src/lib/ReaderNeighbors.svelte", import.meta.url),
  );
  const { js } = compile(source, {
    filename: "ReaderNeighbors.svelte",
    generate: "server",
  });
  const code = js.code.replace(
    "'svelte/internal/server'",
    JSON.stringify(import.meta.resolve("svelte/internal/server")),
  );
  const { default: ReaderNeighbors } = await import(
    "data:text/javascript," + encodeURIComponent(code)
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
  assert.deepEqual(links.map((link) => link.textContent.trim()), [
    "Previous",
    "Next",
  ]);
  assert.deepEqual(links.map((link) => link.getAttribute("href")), [
    "/read/first?from=%2F%3Fview%3Dqueue",
    "/read/last?from=%2F%3Fview%3Dqueue",
  ]);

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
