import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";

test("signed-in pages share heading typography and a phone size", async () => {
  const css = await readFile(
    new URL("../src/routes/app.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /\.app-content > :is\(\.library, \.utility-page, \.account-page, \.capture-shell\) h1 \{[^}]*font-size: var\(--page-heading-size\)/,
  );
  assert.match(css, /--page-heading-size: clamp\(34px, 8.7vw, 46px\)/);
});

test("feed items share the library row and keep accessible names for their icon buttons", async () => {
  const [feed, css] = await Promise.all([
    readFile(
      new URL("../src/routes/(library)/feeds/+page.svelte", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../src/routes/app.css", import.meta.url), "utf8"),
  ]);
  assert.match(
    feed,
    /class="bookmark-row feed-row"[\s\S]+class="bookmark-leading"[\s\S]+class="bookmark-content"[\s\S]+class="row-action"/,
  );
  assert.match(
    feed,
    /name="destination"\s+value="queue"\s+aria-label=\{`Save to Read later: \$\{item\.title\}`\}/,
  );
  assert.match(
    feed,
    /name="destination"\s+value="library"\s+aria-label=\{`Add to Library: \$\{item\.title\}`\}/,
  );
  assert.match(
    feed,
    /aria-label=\{`\$\{item\.read_at \? "Mark unread" : "Mark read"\}: \$\{item\.title\}`\}/,
  );
  assert.match(
    feed,
    /href=\{item\.url\}\s+target="_blank"[^>]*aria-label=\{`Open original: \$\{item\.title\}`\}/,
  );
  assert.match(
    feed,
    /href=\{item\.discussion_url\}\s+target="_blank"[^>]*aria-label=\{`\$\{discussionLabel\(item\.discussion_count\)\}: \$\{item\.title\}`\}/,
  );
  assert.match(
    css,
    /\.row-action \.icon-only\s*\{\s*width: 44px;\s*min-height: 44px;/,
  );
});

test("feed reading actions and bylines use their own spacing", async () => {
  const [reading, item] = await Promise.all([
    readFile(
      new URL("../src/routes/feeds/reading/+page.svelte", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../src/routes/feeds/read/[id]/+page.svelte", import.meta.url),
      "utf8",
    ),
  ]);
  assert.doesNotMatch(reading, /\bcontinue-reading\b/);
  assert.match(
    reading,
    /<button\s+type="button"\s+class="button quiet reading-continue"\s+aria-expanded=/,
  );
  assert.match(
    item,
    /\.reader-heading \.feed-byline \{\s*margin-block-start: 8px/,
  );
});

test("feed menus and management share a cancellable unsubscribe confirmation", async () => {
  for (const page of ["feeds", "feeds/manage"]) {
    const source = await readFile(
      new URL(`../src/routes/(library)/${page}/+page.svelte`, import.meta.url),
      "utf8",
    );
    assert.match(source, /<FeedUnsubscribe\s+/);
  }
  const unsubscribe = await readFile(
    new URL("../src/lib/FeedUnsubscribe.svelte", import.meta.url),
    "utf8",
  );
  assert.match(
    unsubscribe,
    /\.remove-feed\[open\] > summary \{\s*display: none/,
  );
  assert.match(
    unsubscribe,
    /<ConfirmationActions\s+label="Confirm unsubscribe"/,
  );
});

test("input borders stand out against page and field backgrounds in every theme", async () => {
  const css = await readFile(
    new URL("../src/routes/app.css", import.meta.url),
    "utf8",
  );
  const palettes = [
    ...css.matchAll(/([^{}]+)\{([^{}]*--control-border:[^{}]*)\}/g),
  ];
  assert.equal(palettes.length, 8);

  function luminance(hex: string): number {
    const channels = hex.match(/[0-9a-f]{2}/gi)?.map((pair) => {
      const value = Number.parseInt(pair, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
    assert.ok(channels && channels.length === 3);
    const [red, green, blue] = channels;
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  }

  for (const [, selector, rules] of palettes) {
    const border = rules.match(/--control-border:\s*(#[0-9a-f]{6})/)?.[1];
    assert.ok(border);
    for (const background of ["paper", "surface"]) {
      const color = rules.match(
        new RegExp(`--${background}:\\s*(#[0-9a-f]{6})`),
      )?.[1];
      assert.ok(color);
      const foregroundLight = luminance(border);
      const backgroundLight = luminance(color);
      const ratio =
        (Math.max(foregroundLight, backgroundLight) + 0.05) /
        (Math.min(foregroundLight, backgroundLight) + 0.05);
      assert.ok(
        ratio >= 3,
        `${selector.trim()} has low contrast on ${background}`,
      );
    }
  }
});

test("compact feed controls keep issue details and the options menu accessible on phones", async () => {
  const [feed, status] = await Promise.all([
    readFile(
      new URL("../src/routes/(library)/feeds/+page.svelte", import.meta.url),
      "utf8",
    ),
    readFile(
      new URL("../src/lib/FeedCheckStatus.svelte", import.meta.url),
      "utf8",
    ),
  ]);
  assert.match(feed, /<summary\s+[^>]*aria-label="Feed options"/);
  assert.match(
    feed,
    /class="feed-menu-panel">\s*\{#if phone\.current && scopedFeeds\.length\}\s*\{@render refreshControls\(\)\}/,
  );
  assert.match(
    feed,
    /\{#if !phone\.current\}\s*\{@render refreshControls\(\)\}/,
  );
  const narrow = feed.split("@media (max-width: 399px) {")[1];
  assert.match(narrow, /\.feed-menu > summary \{\s*min-width: 44px/);
  assert.match(narrow, /\.feed-menu > summary > span \{\s*display: none/);
  const mobile = status.split("@media (max-width: 700px) {")[1];
  assert.match(
    mobile,
    /details:not\(\[open\]\) \.check-time \{\s*display: none/,
  );
  assert.match(mobile, /summary,\s*\.button \{\s*min-height: 44px/);
});

test("library thumbnail badges require a stored reader version", async () => {
  const page = await readFile(
    new URL(
      "../src/routes/(library)/[[section=library]]/+page.svelte",
      import.meta.url,
    ),
    "utf8",
  );
  assert.match(
    page,
    /\{#if bookmark\.has_reader\}\s*<span\s+class="local-copy"\s+role="img"\s+aria-label="Private copy saved in Bookmarkable"/,
  );
});
