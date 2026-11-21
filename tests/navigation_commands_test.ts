import assert from "node:assert/strict";
import { navigationCommands } from "../src/lib/navigation-commands.ts";

Deno.test("command palette searches destination labels and aliases", () => {
  assert.equal(navigationCommands("", false)[0].href, "/?view=queue");
  assert.deepEqual(
    navigationCommands("  OPML  ", false).map(({ href }) => href),
    ["/export"],
  );
  assert.ok(
    navigationCommands("rss folders", false).some(({ href }) =>
      href === "/feeds/manage"
    ),
  );
  assert.deepEqual(navigationCommands("not-a-destination", false), []);
});

Deno.test("command palette only offers admin links to admins", () => {
  assert.deepEqual(navigationCommands("admin", false), []);
  assert.equal(navigationCommands("admin", true)[0].href, "/admin");
});
