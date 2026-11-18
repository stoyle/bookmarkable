import assert from "node:assert/strict";
import { detailsInput, saveInput } from "../src/lib/bookmark-input.ts";
import { bookmarkTitle } from "../src/lib/bookmark-title.ts";

Deno.test("capture title and tags are normalized without requiring either field", () => {
  const url = "https://example.org/article";
  assert.deepEqual(saveInput.parse({ url }), { url });
  assert.deepEqual(
    saveInput.parse({
      url,
      title: " A title ",
      tags: " TypeScript, NORGE, typescript ",
    }),
    { url, title: "A title", tags: ["typescript", "norge"] },
  );
  assert.equal(
    saveInput.safeParse({ url, tags: "x".repeat(41) }).success,
    false,
  );
  assert.equal(
    detailsInput.parse({ tags: "", notes: "", title: " " }).title,
    "",
  );
});

Deno.test("link-only bookmark labels fall back to a readable slug or domain", () => {
  const url = "https://example.org/sport/en-artikkel/12345";
  assert.equal(bookmarkTitle("Published title", url), "Published title");
  assert.equal(bookmarkTitle(url, url), "en artikkel");
  assert.equal(bookmarkTitle("", "https://example.org/12345"), "example.org");
  assert.equal(
    bookmarkTitle("", "https://example.org/bl%C3%A5b%C3%A6r"),
    "blåbær",
  );
});
