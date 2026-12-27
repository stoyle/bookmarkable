import { test } from "node:test";
import assert from "node:assert/strict";
import { readYouTubeMetadata } from "../src/lib/server/link-preview.ts";
import { parseTranscript } from "../src/lib/server/youtube-transcript.ts";
import { youtubeEmbedUrl, youtubeVideoId } from "../src/lib/youtube.ts";

const id = "dQw4w9WgXcQ";

test("YouTube metadata recognizes video links across share formats", () => {
  for (const url of [
    `https://www.youtube.com/watch?list=abc&v=${id}&t=30`,
    `https://youtu.be/${id}?si=shared&t=30`,
    `https://m.youtube.com/shorts/${id}`,
    `https://youtube.com/live/${id}`,
    `https://music.youtube.com/watch?v=${id}`,
    `https://www.youtube.com/embed/${id}`,
  ])
    assert.equal(youtubeVideoId(url), id);

  for (const url of [
    "https://www.youtube.com/@channel",
    "https://www.youtube.com/playlist?list=abc",
    "https://www.youtube.com/watch?v=invalid",
    "https://www.youtube.com/watch?list=abc",
    `https://youtu.be/${id}/something-else`,
    `https://www.youtube.com.example/watch?v=${id}`,
    `https://www.youtube.com@example.org/watch?v=${id}`,
    `https://www.youtube.com:8443/watch?v=${id}`,
  ])
    assert.equal(youtubeVideoId(url), null);
});

test("YouTube metadata keeps the title, channel and thumbnail", () => {
  const thumbnailUrl = `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;
  const video = {
    type: "video",
    title: "  The   video ",
    author_name: " Example channel ",
    thumbnail_url: thumbnailUrl,
    html: "<iframe></iframe>",
  };
  assert.deepEqual(readYouTubeMetadata(video), {
    title: "The video",
    publisher: "YouTube",
    byline: "Example channel",
    thumbnailUrl,
    description: "",
    readingMinutes: null,
  });
  assert.equal(
    readYouTubeMetadata({ ...video, thumbnail_url: "https://example.org/img" })
      .thumbnailUrl,
    null,
  );
  assert.throws(() => readYouTubeMetadata({ ...video, title: "" }));
  assert.throws(() => readYouTubeMetadata({ ...video, type: "rich" }));
});

test("player uses only the video ID and requests captions without autoplay", () => {
  assert.equal(
    youtubeEmbedUrl(id),
    `https://www.youtube-nocookie.com/embed/${id}?cc_load_policy=1`,
  );
});

test("transcripts are bounded plain text with no active markup", () => {
  for (const bad of ["", "  ", null, "a\0b", "x".repeat(100001)])
    assert.equal(parseTranscript(bad), null);
  assert.deepEqual(parseTranscript("  A & B\r\n<iframe>\n\nNext  "), {
    text: "A & B\n<iframe>\n\nNext",
    html: "<p>A &amp; B<br>&lt;iframe&gt;</p><p>Next</p>",
  });
});
