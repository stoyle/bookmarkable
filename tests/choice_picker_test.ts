import { test } from "node:test";
import assert from "node:assert/strict";
import { searchChoices } from "../src/lib/choice-picker.ts";

test("the website picker finds options in a long list and retains the selected value while searching", () => {
  const websites = Array.from({ length: 150 }, (_, index) => {
    const domain = `site-${index}.example`;
    return { value: domain, label: domain };
  });
  const { selected, matches, hiddenSelection } = searchChoices(
    websites,
    "site-4.example",
    "  SITE-149 ",
  );
  assert.equal(selected.value, "site-4.example");
  assert.equal(hiddenSelection, selected);
  assert.deepEqual(matches, [websites[149]]);
  assert.equal(searchChoices(websites, selected.value, "").matches.length, 150);
  assert.equal(
    searchChoices(websites, selected.value, "").hiddenSelection,
    undefined,
  );
});

test("website choices render one page and search across all pages", () => {
  const websites = Array.from({ length: 710 }, (_, index) => ({
    value: `site-${index}.example`,
    label: `site-${index}.example`,
  }));
  const selected = websites[709];
  const first = searchChoices(websites, selected.value, "", 0, 40);
  assert.deepEqual(first.matches, websites.slice(0, 40));
  assert.equal(first.hiddenSelection, selected);
  const last = searchChoices(websites, selected.value, "", 17, 40);
  assert.deepEqual(last.matches, websites.slice(680));
  assert.equal(last.pageCount, 18);
  assert.equal(last.hiddenSelection, undefined);
  const filtered = searchChoices(websites, selected.value, "SITE-709", 17, 40);
  assert.equal(filtered.currentPage, 0);
  assert.deepEqual(filtered.matches, [selected]);
});
