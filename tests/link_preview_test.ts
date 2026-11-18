import assert from "node:assert/strict";
import { readLinkPreview } from "../src/lib/server/link-preview.ts";

function preview(html: string) {
  return readLinkPreview({
    source: new TextEncoder().encode(html),
    url: "https://news.example.org/features/story",
    contentType: "text/html",
  });
}

Deno.test("link preview uses publisher metadata and resolves the thumbnail", () => {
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

Deno.test("link preview can identify a page that has no metadata", () => {
  assert.deepEqual(preview("<p>Nothing in the head</p>"), {
    domain: "news.example.org",
    title: "news.example.org",
    description: "",
    thumbnailUrl: null,
  });
});
