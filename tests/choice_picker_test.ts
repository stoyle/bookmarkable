import assert from "node:assert/strict";
import { searchChoices } from "../src/lib/choice-picker.ts";

Deno.test("the website picker finds options in a long list and retains the selected value while searching", () => {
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
