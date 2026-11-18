import assert from "node:assert/strict";
import {
  captureFragment,
  shareCapturePrefix,
} from "../src/lib/capture-link.ts";

Deno.test("iPhone capture keeps the full URL and requires confirmation", () => {
  const url = "https://example.org/story?q=a%26b&lang=nb#two+two";
  const handoff = new URL(
    shareCapturePrefix("https://bookmarks.example.org") +
      encodeURIComponent(url),
  );
  assert.equal(handoff.pathname, "/capture");
  assert.equal(handoff.search, "");
  const capture = captureFragment(handoff.hash);
  assert.equal(capture.shared, true);
  assert.equal(capture.input.data?.url, url);
  assert.equal(captureFragment("#share=%").input.success, false);
  assert.equal(
    captureFragment("#share=javascript%3Aalert%281%29").input.success,
    false,
  );
});

Deno.test("the bookmarklet can still capture a passage with one click", () => {
  const input = {
    url: "https://example.org/story",
    title: "Story",
    quote: "A & B + C",
  };
  assert.deepEqual(captureFragment(`#${new URLSearchParams(input)}`), {
    shared: false,
    input: { success: true, data: input },
  });
});
