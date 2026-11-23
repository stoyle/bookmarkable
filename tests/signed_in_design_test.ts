import assert from "node:assert/strict";

Deno.test("signed-in pages share heading typography and a phone size", async () => {
  const css = await Deno.readTextFile(
    new URL("../src/routes/app.css", import.meta.url),
  );
  assert.match(
    css,
    /\.app-content > :is\(\.library, \.utility-page, \.account-page, \.capture-shell\) h1 \{[^}]*font-size: var\(--page-heading-size\)/,
  );
  assert.match(css, /--page-heading-size: clamp\(34px, 8.7vw, 46px\)/);
});

Deno.test("compact feed actions keep accessible names when their captions are hidden", async () => {
  const feed = await Deno.readTextFile(
    new URL("../src/routes/(library)/feeds/+page.svelte", import.meta.url),
  );
  assert.match(
    feed,
    /name="destination" value="queue" aria-label="Save to Read later"/,
  );
  assert.match(
    feed,
    /name="destination" value="library" aria-label="Add to Library"/,
  );
  assert.match(
    feed,
    /aria-label=\{item\.read_at \? "Mark unread" : "Mark read"\}/,
  );
  assert.match(feed, /\.feed-actions \.button \{\s*min-height: 44px/);
});
