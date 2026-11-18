import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { articleThumbnail } from "../src/lib/server/thumbnail.ts";

const source = "https://news.example.org/features/story";
const choose = (html: string, metadata = "") =>
  articleThumbnail(JSDOM.fragment(html), source, JSDOM.fragment(metadata));

Deno.test("publisher preview wins over article images", () => {
  assert.equal(
    choose(
      '<img src="/wide.jpg" width="1200" height="800">',
      '<meta property="og:image" content="preview.jpg">',
    ),
    "https://news.example.org/features/preview.jpg",
  );
});

Deno.test("a tiny or decorative publisher preview falls back to the largest useful article image", () => {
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

Deno.test("figure markup breaks a tie between unmeasured images", () => {
  assert.equal(
    choose(
      '<img src="/unsized.jpg"><figure><img src="//cdn.example.org/figure.jpg"></figure>',
    ),
    "https://cdn.example.org/figure.jpg",
  );
});

Deno.test("ambiguous images, tracking pixels, and local URLs produce no thumbnail", () => {
  assert.equal(choose('<img src="/one.jpg"><img src="/two.jpg">'), null);
  assert.equal(
    choose(
      '<img src="/dot.gif" width="1" height="1"><img src="http://127.0.0.1/cover.jpg"><img src="data:image/png;base64,AA">',
    ),
    null,
  );
});
