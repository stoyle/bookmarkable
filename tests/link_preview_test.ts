import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readBookmarkMetadata,
  readLinkPreview,
} from "../src/lib/server/link-preview.ts";

function preview(html: string) {
  return readLinkPreview({
    source: new TextEncoder().encode(html),
    url: "https://news.example.org/features/story",
    contentType: "text/html",
  });
}

test("link preview uses publisher metadata and resolves the thumbnail", () => {
  assert.deepEqual(
    preview(`<title>Fallback</title>
      <meta property="og:title" content="  The  article ">
      <meta name="description" content="An &amp; example">
      <meta property="og:image" content="/photo.jpg">`),
    {
      domain: "news.example.org",
      title: "The article",
      description: "An & example",
      thumbnailUrl: "https://news.example.org/photo.jpg",
    },
  );
});

test("archive opt-outs expose only a bounded title from the page head", () => {
  const restricted = (html: string) =>
    preview(`<meta name="robots" content="noarchive">${html}`);
  for (const [html, bookmarkTitle] of [
    [
      '<title>  A &amp; B  </title><meta property="og:title" content="Teaser">',
      "A & B",
    ],
    [
      '<title>news.example.org</title><meta property="og:title" content="Headline">',
      "Headline",
    ],
    [`<title>${"x".repeat(300)}</title>`, "x".repeat(240)],
    ["<body><h1>Private text</h1><title>Body</title></body>", undefined],
  ]) {
    assert.throws(() => restricted(html ?? ""), {
      code: "publisher_archive_meta_noarchive",
      bookmarkTitle,
    });
  }
});

test("link preview can identify a page that has no metadata", () => {
  assert.deepEqual(preview("<p>Nothing in the head</p>"), {
    domain: "news.example.org",
    title: "news.example.org",
    description: "",
    thumbnailUrl: null,
  });
});

test("link-only bookmarks keep preview metadata and an estimate from readable text", () => {
  const source = (html: string) => ({
    source: new TextEncoder().encode(html),
    url: "https://news.example.org/features/story",
    contentType: "text/html",
  });
  assert.deepEqual(
    readBookmarkMetadata(
      source(`
    <title>Fallback</title><meta property="og:title" content="The article">
    <meta property="og:description" content="Publisher teaser">
    <meta property="og:site_name" content="Example News">
    <meta property="og:image" content="/photo.jpg">
    <meta name="author" content="Example Author">
    <main><article><p>${"readable words ".repeat(230)}</p></article></main>`),
    ),
    {
      title: "The article",
      description: "Publisher teaser",
      publisher: "Example News",
      byline: "Example Author",
      thumbnailUrl: "https://news.example.org/photo.jpg",
      readingMinutes: 2,
    },
  );
  assert.throws(
    () =>
      readBookmarkMetadata(
        source(`
    <meta name="robots" content="noarchive"><title>Publisher article</title>`),
      ),
    /asks reading services not to save/,
  );
});
