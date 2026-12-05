import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeedHideDraft } from "../src/lib/feed-hide-rules.ts";

const draft = {
  name: "Promotions",
  scopes: ["all"],
  titleOnly: false,
  expiresOn: "",
};

test("feed expressions give AND higher precedence and honor grouping", () => {
  const parse = (terms: string) =>
    parseFeedHideDraft({ ...draft, terms, boolean: true });
  assert.deepEqual(parse("sponsored OR shopping AND Black Friday"), {
    terms: ["sponsored", "shopping", "Black Friday"],
    logic: [1, 2, 3, -1, -2],
    feedIds: null,
    folderIds: null,
  });
  assert.deepEqual(
    parse('(sponsored OR "Buy AND Save") AND shopping\nBlack Friday'),
    {
      terms: ["sponsored", "Buy AND Save", "shopping", "Black Friday"],
      logic: [1, 2, -2, 3, -1, 4, -2],
      feedIds: null,
      folderIds: null,
    },
  );
  for (
    const terms of [
      "sponsored AND",
      "(shopping",
      '"Black Friday',
      "sponsored OR OR shopping",
    ]
  ) {
    assert.ok("error" in parse(terms), terms);
  }
});

test("existing rules keep operator words and parentheses as literal text", () => {
  const terms = ["Buy AND Save (today)", "Carbon OR Steel"];
  assert.deepEqual(parseFeedHideDraft({ ...draft, terms: terms.join("\n") }), {
    terms,
    logic: null,
    feedIds: null,
    folderIds: null,
  });
});
