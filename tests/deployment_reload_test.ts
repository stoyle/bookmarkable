import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { parse } from "svelte/compiler";

test("a detected deployment reloads only after navigation to the destination", async () => {
  const source = await readFile(
    new URL("../src/routes/+layout.svelte", import.meta.url),
    "utf8",
  );
  const { instance } = parse(source, { modern: true });
  const registration = instance?.content.body.find(
    (statement) =>
      statement.type === "ExpressionStatement" &&
      statement.expression.type === "CallExpression" &&
      statement.expression.callee.type === "Identifier" &&
      statement.expression.callee.name === "afterNavigate",
  );
  assert.ok(
    registration &&
      "start" in registration &&
      "end" in registration &&
      typeof registration.start === "number" &&
      typeof registration.end === "number",
  );

  const updated = { current: false };
  const reloaded: string[] = [];
  const location = {
    href: "/library",
    reload() {
      reloaded.push(this.href);
    },
  };
  type Navigate = (navigation: { type: string }) => void;
  let navigate: Navigate | undefined;
  runInNewContext(source.slice(registration.start, registration.end), {
    afterNavigate: (callback: Navigate) => (navigate = callback),
    updated,
    location,
  });
  assert.ok(navigate);
  navigate({ type: "link" });
  updated.current = true;
  navigate({ type: "enter" });
  assert.deepEqual(reloaded, []);

  for (const [type, href] of [
    ["link", "/feeds"],
    ["goto", "/library?q=example"],
    ["form", "/library?q=second"],
    ["popstate", "/read-later"],
  ]) {
    location.href = href;
    navigate({ type });
    assert.equal(reloaded.at(-1), href);
  }
  assert.equal(reloaded.length, 4);
});
