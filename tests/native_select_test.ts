import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "svelte/compiler";

function containsNativeSelect(node: unknown): boolean {
  if (!node || typeof node !== "object") return false;

  if (
    "type" in node &&
    ((node.type === "RegularElement" &&
      "name" in node &&
      String(node.name).toLowerCase() === "select") ||
      (node.type === "SvelteElement" &&
        "tag" in node &&
        node.tag &&
        typeof node.tag === "object" &&
        "type" in node.tag &&
        node.tag.type === "Literal" &&
        "value" in node.tag &&
        String(node.tag.value).toLowerCase() === "select"))
  )
    return true;

  return Object.values(node).some(containsNativeSelect);
}

function usesNativeSelect(source: string, filename: string) {
  return filename.endsWith(".svelte")
    ? containsNativeSelect(parse(source, { filename, modern: true }).fragment)
    : /<select(?=[\s/>])/i.test(source);
}

test("native dropdown guard recognizes nested and static dynamic selects", () => {
  assert.equal(
    usesNativeSelect("{#if show}<select></select>{/if}", "Check.svelte"),
    true,
  );
  assert.equal(
    usesNativeSelect('<svelte:element this={"select"} />', "Check.svelte"),
    true,
  );
  assert.equal(
    usesNativeSelect("<!-- <select> --> <ChoicePicker />", "Check.svelte"),
    false,
  );
  assert.equal(
    usesNativeSelect("<SELECT disabled></SELECT>", "app.html"),
    true,
  );
});

test("application templates use ChoicePicker instead of native selects", async () => {
  const sourceDir = fileURLToPath(new URL("../src/", import.meta.url));
  const filenames = (await readdir(sourceDir, { recursive: true })).filter(
    (filename) => /\.(svelte|html)$/.test(filename),
  );
  assert.ok(filenames.length > 0, "Expected application templates to check");

  const violations: string[] = [];
  for (const filename of filenames) {
    const source = await readFile(join(sourceDir, filename), "utf8");
    if (usesNativeSelect(source, filename)) violations.push(`src/${filename}`);
  }
  assert.deepEqual(
    violations.sort(),
    [],
    "Use ChoicePicker instead of a native <select> in these templates",
  );
});
