import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { bookPages, bookRibbon, brandFavicon } from "../src/lib/brand-mark.ts";

test("robots.txt disallows crawling all paths for every crawler", async () => {
  const robots = await readFile(
    new URL("../static/robots.txt", import.meta.url),
    "utf8",
  );
  assert.equal(robots.trim(), "User-agent: *\nDisallow: /");
});

test("mobile tabs reserve the same bottom clearance as the scrolling page", async () => {
  const css = await readFile(
    new URL("../src/routes/app.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /--mobile-nav-bottom:\s*max\(\s*var\(--mobile-nav-min-bottom\),\s*env\(safe-area-inset-bottom, 0px\)/,
  );
  assert.match(
    css,
    /--mobile-nav-height:\s*calc\(64px \+ var\(--mobile-nav-bottom\)\)/,
  );
  assert.match(
    css,
    /\.sidebar-navigation,\s*\.reader-neighbors-mobile\s*\{[^}]*inset-block-end:\s*var\(--mobile-nav-bottom\)[^}]*border-radius:\s*24px/,
  );
  assert.match(
    css,
    /\.app-shell\s*\{[^}]*padding-block-end:\s*var\(--mobile-nav-height\)/,
  );
  assert.match(
    css,
    /\(display-mode: standalone\)\s*\{\s*:root\s*\{\s*--mobile-nav-min-bottom:\s*16px/,
  );
});

test("the feed stream uses sticky reader chrome and compact phone actions", async () => {
  const [page, css] = await Promise.all([
    readFile(
      new URL("../src/routes/feeds/reading/+page.svelte", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../src/routes/app.css", import.meta.url), "utf8"),
  ]);
  assert.match(
    page,
    /<div class="reader-chrome">\s*<nav class="reader-bar reading-bar"/,
  );
  assert.match(
    css,
    /\.reader-chrome\s*\{\s*display: block;\s*position: sticky/,
  );
  assert.match(page, /<footer>[\s\S]*<div class="feed-reader-actions">/);
  assert.match(
    css,
    /\.feed-reader-actions \.button\s*\{[^}]*width: 44px;[^}]*min-height: 44px;/,
  );
});

test("the mobile article reader gives reading controls their own toolbar row", async () => {
  const [page, css] = await Promise.all([
    readFile(
      new URL("../src/routes/read/[id]/+page.svelte", import.meta.url),
      "utf8",
    ),
    readFile(new URL("../src/routes/app.css", import.meta.url), "utf8"),
  ]);
  assert.match(
    page,
    /<div class="article-reader-status">[\s\S]*?<form class="reading-state"[\s\S]*?<span>Read &amp; next<\/span>/,
  );
  assert.match(
    css,
    /\.article-reader-status\s*\{\s*grid-column:\s*1 \/ -1;[^}]*gap:\s*6px 12px;/,
  );
  assert.match(
    css,
    /\.article-reader-status \.button\s*\{[^}]*min-height:\s*44px;/,
  );
});

test("overlay entrances are limited to open controls and respect reduced motion", async () => {
  const css = await readFile(
    new URL("../src/routes/app.css", import.meta.url),
    "utf8",
  );
  assert.match(
    css,
    /@media \(prefers-reduced-motion: no-preference\)\s*\{\s*\.command-palette\[open\]\s*\{[^}]*animation:[^;]*overlay-enter/,
  );
  assert.match(
    css,
    /@media \(max-width: 700px\) and \(prefers-reduced-motion: no-preference\)\s*\{\s*\.sidebar-secondary\.mobile-open\s*\{[^}]*animation:[^;]*overlay-enter/,
  );
});

test("the browser icon uses the selected palette and the shared book mark", () => {
  const palette = ["#aabbfd", "#192447", "#c7adf1"] as const;
  const url = brandFavicon(...palette);
  assert.ok(url.startsWith("data:image/svg+xml,"));
  assert.ok(!url.includes("#"));
  const svg = decodeURIComponent(url.slice(url.indexOf(",") + 1));
  for (const color of palette) assert.ok(svg.includes(`fill="${color}"`));
  for (const path of [bookPages, bookRibbon]) {
    assert.ok(svg.includes(`d="${path}"`));
  }
});

test("Bookmarkable can launch from the Home Screen as a standalone app", async () => {
  const app = await readFile(
    new URL("../src/app.html", import.meta.url),
    "utf8",
  );
  assert.match(app, /rel="icon" href="\/favicon\.png"/);
  assert.match(
    app,
    /rel="manifest" href="\/app\.webmanifest"/,
  );
  assert.match(
    app,
    /rel="apple-touch-icon" href="\/apple-touch-icon\.png"/,
  );

  const assets = new URL("../static/", import.meta.url);
  const manifest = JSON.parse(
    await readFile(new URL("app.webmanifest", assets), "utf8"),
  );
  assert.equal(manifest.name, "Bookmarkable");
  assert.equal(manifest.display, "standalone");
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");

  const icons = new Map<string, string>([
    ["64x64", "favicon.png"],
    ["180x180", "apple-touch-icon.png"],
  ]);
  for (const { sizes, src } of manifest.icons) icons.set(sizes, src);
  for (const size of [64, 180, 192, 512]) {
    const src = icons.get(`${size}x${size}`);
    assert.ok(src, `Missing ${size}px icon`);
    const png = await readFile(new URL(src, assets));
    assert.equal(new TextDecoder().decode(png.subarray(12, 16)), "IHDR");
    const header = new DataView(png.buffer, png.byteOffset, png.byteLength);
    assert.equal(header.getUint32(16), size);
    assert.equal(header.getUint32(20), size);
  }
});
