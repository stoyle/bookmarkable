import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import {
  passageNoteInput,
  readerHighlightInput,
} from "../src/lib/bookmark-input.ts";
import {
  passageContainsPoint,
  passageEdge,
  passagePopoverPosition,
  passageRange,
  passageTextRanges,
  selectedPassage,
} from "../src/lib/passage-range.ts";

test("passage offsets preserve inline markup and repeated text", () => {
  const { window } = new JSDOM(
    "<article><p>🍏 A <strong>quote</strong>.</p><p>A <em>quote</em>.</p></article><p>Outside</p>",
  );
  const article = window.document.querySelector("article")!;
  const paragraph = article.lastElementChild!;
  const selection = window.getSelection()!;
  const range = window.document.createRange();
  range.setStart(paragraph.firstChild!, 0);
  range.setEnd(paragraph.querySelector("em")!.firstChild!, 5);
  selection.addRange(range);

  const passage = selectedPassage(article, selection)!;
  assert.deepEqual(passage, { quote: "A quote", start: 11, end: 18 });
  const rebuilt = passageRange(
    article,
    passage.start,
    passage.end,
    passage.quote,
  );
  assert.equal(rebuilt?.toString(), "A quote");
  assert.equal(rebuilt?.commonAncestorContainer, paragraph);
  assert.equal(
    passageRange(article, passage.start, passage.end, "A wrong"),
    null,
  );
  assert.equal(
    readerHighlightInput.safeParse({ ...passage, version: 1 }).success,
    true,
  );
  assert.equal(
    readerHighlightInput.safeParse({ ...passage, end: 17, version: 1 }).success,
    false,
  );

  selection.removeAllRanges();
  range.setEnd(window.document.querySelector("article + p")!.firstChild!, 1);
  selection.addRange(range);
  assert.equal(selectedPassage(article, selection), null);
  window.close();
});

test("passage notes accept blank edits and enforce the storage limit", () => {
  assert.deepEqual(passageNoteInput.parse({ note: "  Keep this.\n" }), {
    note: "Keep this.",
  });
  assert.deepEqual(passageNoteInput.parse({ note: "" }), { note: "" });
  assert.equal(passageNoteInput.safeParse({ note: "\0" }).success, false);
  assert.equal(
    passageNoteInput.safeParse({ note: "x".repeat(2001) }).success,
    false,
  );
});

test("passage controls anchor to the visible edge of a multiline selection", () => {
  const { window } = new JSDOM("<article>Highlighted text</article>");
  try {
    const range = window.document.createRange();
    const first = new window.DOMRect(20, 20, 70, 16);
    const last = new window.DOMRect(20, 40, 35, 16);
    Object.defineProperty(range, "getClientRects", {
      value: () => [first, last, new window.DOMRect(55, 40, 0, 16)],
    });
    assert.equal(passageEdge(range), last);
    assert.equal(passageEdge(range, true), first);
  } finally {
    window.close();
  }
});

test("highlight clicks hit the painted lines and skip the gap between them", () => {
  const lines = [
    { left: 40, right: 120, top: 20, bottom: 36 },
    { left: 20, right: 70, top: 44, bottom: 60 },
  ];
  assert.equal(passageContainsPoint(lines, 100, 25), true);
  assert.equal(passageContainsPoint(lines, 30, 52), true);
  assert.equal(passageContainsPoint(lines, 55, 39), false);
  assert.equal(passageContainsPoint(lines, 100, 52), false);
});

test("the highlight popover stays near the pointer and inside the viewport", () => {
  assert.deepEqual(
    passagePopoverPosition({ x: 50, y: 50 }, 200, 100, 400, 300),
    { x: 58, y: 58 },
  );
  assert.deepEqual(
    passagePopoverPosition({ x: 390, y: 280 }, 200, 100, 400, 300),
    { x: 192, y: 172 },
  );
  assert.deepEqual(
    passagePopoverPosition({ x: 390, y: 140 }, 200, 280, 400, 300),
    { x: 192, y: 8 },
  );
});

test("multiline highlights measure just the covered text, including markup", () => {
  const { window } = new JSDOM(
    "<article><p>Before a</p><p><b>short</b> line</p><p>ends here after</p></article>",
  );
  try {
    const root = window.document.querySelector("article")!;
    const quote = "a" + "short line" + "ends here";
    const range = passageRange(root, 7, 7 + quote.length, quote)!;
    assert.deepEqual(
      Array.from(passageTextRanges(range), (part) => part.toString()),
      ["a", "short", " line", "ends here"],
    );
  } finally {
    window.close();
  }
});
