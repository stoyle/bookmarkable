import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";

test("app font preloads use the same cacheable URLs as the font faces", async () => {
  const routes = new URL("../src/routes/", import.meta.url);
  const [layout, css] = await Promise.all([
    readFile(new URL("+layout.svelte", routes), "utf8"),
    readFile(new URL("app.css", routes), "utf8"),
  ]);
  const faces = [...css.matchAll(/src: url\("([^"]+\.woff2)"\)/g)].map(
    ([, path]) => path.replace(/^\.\.\/lib\/fonts\//, ""),
  );
  const preloads = [
    ...layout.matchAll(
      /<link\s+rel="preload"\s+href=\{(\w+)\}\s+as="font"\s+type="font\/woff2"\s+crossorigin="anonymous"\s*\/?\s*>/g,
    ),
  ].map(([, binding]) => binding);
  const preloadedFonts = [
    ...layout.matchAll(
      /import (\w+) from "\.\.\/lib\/fonts\/([^"]+\.woff2)\?url";/g,
    ),
  ]
    .filter(([, binding]) => preloads.includes(binding))
    .map(([, , path]) => path);
  assert.equal(faces.length, 2);
  assert.deepEqual(preloadedFonts.sort(), faces.sort());
});
