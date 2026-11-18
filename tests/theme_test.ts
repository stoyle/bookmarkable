import assert from "node:assert/strict";
import { readTheme, themeGroups } from "../src/lib/theme.ts";

Deno.test("appearance keeps legacy choices and falls back to Garden", () => {
  assert.equal(readTheme("light"), "light");
  assert.equal(readTheme("dark"), "dark");
  assert.equal(readTheme(null), "light");
  assert.equal(readTheme("unknown"), "light");
  assert.deepEqual(themeGroups.map(({ themes }) => themes.length), [3, 3]);
  for (const { themes } of themeGroups) {
    for (const { id } of themes) assert.equal(readTheme(id), id);
  }
});
