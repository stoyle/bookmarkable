import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  fetchPublicRaster,
  matchesRasterType,
} from "../src/lib/server/public-url.ts";
import { articleThumbnail } from "../src/lib/server/thumbnail.ts";

const source = "https://news.example.org/features/story";
const choose = (html: string, metadata = "") =>
  articleThumbnail(JSDOM.fragment(html), source, JSDOM.fragment(metadata));

test("publisher preview wins over article images", () => {
  assert.equal(
    choose(
      '<img src="/wide.jpg" width="1200" height="800">',
      '<meta property="og:image" content="preview.jpg">',
    ),
    "https://news.example.org/features/preview.jpg",
  );
});

test("a tiny or decorative publisher preview falls back to the largest useful article image", () => {
  const content =
    '<img src="/mid.jpg" width="360" height="200"><img src="/logo.png" width="2000" height="1200"><img src="/wide.jpg" width="1200" height="800">';
  assert.equal(
    choose(
      content,
      '<meta property="og:image" content="/preview.jpg"><meta property="og:image:width" content="1">',
    ),
    "https://news.example.org/wide.jpg",
  );
});

test("figure markup breaks a tie between unmeasured images", () => {
  assert.equal(
    choose(
      '<img src="/unsized.jpg"><figure><img src="//cdn.example.org/figure.jpg"></figure>',
    ),
    "https://cdn.example.org/figure.jpg",
  );
});

test("ambiguous images, tracking pixels, and local URLs produce no thumbnail", () => {
  assert.equal(choose('<img src="/one.jpg"><img src="/two.jpg">'), null);
  assert.equal(
    choose(
      '<img src="/dot.gif" width="1" height="1"><img src="http://127.0.0.1/cover.jpg"><img src="data:image/png;base64,AA">',
    ),
    null,
  );
});

test("thumbnail downloads only accept raster bytes matching the declared type", () => {
  const bytes = (value: string) => new TextEncoder().encode(value);
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0]);
  assert.equal(matchesRasterType(png, "image/png"), true);
  assert.equal(matchesRasterType(png, "image/jpeg"), false);
  assert.equal(matchesRasterType(bytes("GIF89a"), "image/gif"), true);
  assert.equal(matchesRasterType(bytes("RIFF0000WEBP"), "image/webp"), true);
  assert.equal(matchesRasterType(bytes("0000ftypavif"), "image/avif"), true);
  assert.equal(matchesRasterType(bytes("<svg></svg>"), "image/svg+xml"), false);
  assert.equal(matchesRasterType(bytes("<html>"), "image/png"), false);
  assert.equal(matchesRasterType(png.subarray(0, 4), "image/png"), false);
});

test("thumbnail downloads use the public address restrictions", async () => {
  await assert.rejects(
    fetchPublicRaster("http://127.0.0.1", 1024),
    /not public/,
  );
});

test("site icon directory entries must fit within the downloaded image", () => {
  const ico = new Uint8Array(30);
  ico.set([0, 0, 1, 0, 1, 0]);
  ico[14] = 8;
  ico[18] = 22;
  assert.equal(matchesRasterType(ico, "image/x-icon"), true);
  ico[18] = 23;
  assert.equal(matchesRasterType(ico, "image/vnd.microsoft.icon"), false);
});
