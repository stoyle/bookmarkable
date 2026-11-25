import assert from "node:assert/strict";
import {
  isReaderReferrer,
  readListReturn,
  restoreListRow,
  returnBookmark,
} from "../src/lib/library-return.ts";

Deno.test("a full navigation can restore the list position from a same-origin reader", () => {
  const origin = "https://bookmarks.example";
  assert.equal(
    isReaderReferrer(`${origin}/read/bookmark?from=%2Fread-later`, origin),
    true,
  );
  for (
    const referrer of [
      "",
      `${origin}/read-later`,
      `${origin}/read/bookmark/original`,
      "https://elsewhere.example/read/bookmark",
    ]
  ) {
    assert.equal(isReaderReferrer(referrer, origin), false);
  }
});

Deno.test("reader list return validates data read from browser storage", () => {
  const path = "/read-later?tag=web";
  const saved = { path, opened: "a", order: ["a", "b"], offset: 240 };
  assert.deepEqual(
    readListReturn({ getItem: () => JSON.stringify(saved) }, path),
    {
      ...saved,
      rowTop: null,
      keyboard: false,
    },
  );
  for (
    const value of [
      { ...saved, path: "/library" },
      { ...saved, opened: 42 },
      { ...saved, order: ["a", null] },
      { ...saved, keyboard: "yes" },
    ]
  ) {
    assert.equal(
      readListReturn({ getItem: () => JSON.stringify(value) }, path),
      null,
    );
  }
});

Deno.test("returns to the row's previous position after the list changes", () => {
  const calls: [string, number | undefined][] = [];
  const viewport = {
    scrollBy: (options: ScrollToOptions) => calls.push(["by", options.top]),
    scrollTo: (options: ScrollToOptions) => calls.push(["to", options.top]),
  } as Pick<Window, "scrollBy" | "scrollTo">;
  const link = {
    dataset: { itemId: "c" },
    getBoundingClientRect: () => ({ top: 100 }),
  } as unknown as HTMLAnchorElement;
  const saved = {
    opened: "b",
    order: ["a", "b", "c"],
    offset: 240,
    rowTop: 55,
  };
  assert.equal(restoreListRow(saved, [link], viewport), link);
  assert.equal(restoreListRow(saved, [], viewport), undefined);
  assert.deepEqual(calls, [["by", 45], ["to", 240]]);
});

Deno.test("returning to the library focuses the original bookmark if present", () => {
  assert.equal(returnBookmark("b", ["a", "b", "c"], ["c", "b", "a"]), "b");
});

Deno.test("returning after a bookmark leaves the list focuses the next available row", () => {
  assert.equal(returnBookmark("b", ["a", "b", "c", "d"], ["a", "d"]), "d");
  assert.equal(returnBookmark("c", ["a", "b", "c"], ["a", "b", "d"]), "d");
  assert.equal(returnBookmark("c", ["a", "b", "c"], ["a", "b"]), "b");
  assert.equal(returnBookmark("c", ["c"], []), undefined);
});
