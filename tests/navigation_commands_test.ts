import { test } from "node:test";
import assert from "node:assert/strict";
import { paletteCommands } from "../src/lib/navigation-commands.ts";

test("palette keeps matching destinations ahead of the library search", () => {
  const initial = paletteCommands("", false);
  assert.equal(initial[0].href, "/read-later");
  assert.ok(initial.some(({ href }) => href === "/library#search"));
  assert.deepEqual(
    paletteCommands("  OPML  ", false).map(({ href }) => href),
    ["/import", "/export", "/library?q=OPML"],
  );
  assert.equal(paletteCommands("import bookmarks", false)[0].label, "Import");
  assert.equal(paletteCommands("rss folders", false)[0].href, "/feeds/manage");
  assert.equal(
    paletteCommands("install extension", false)[0].href,
    "/capture/extension",
  );
  assert.equal(paletteCommands("firefox", false)[0].href, "/capture/extension");
  assert.equal(paletteCommands("mcp", false)[0].href, "/connecting-ai");
  assert.equal(paletteCommands("ai setup", true)[0].label, "Connecting AI");
  assert.equal(paletteCommands("starred", false)[0].href, "/starred");
});

test("free text becomes a normalized, safely encoded library search", () => {
  const commands = paletteCommands("  fjord & review#1\0 ", false);
  assert.equal(commands.length, 1);
  assert.equal(commands[0].label, "Search library for “fjord & review#1”");
  assert.equal(commands[0].href, "/library?q=fjord+%26+review%231");
});

test("command palette only offers admin links to admins", () => {
  assert.deepEqual(
    paletteCommands("admin", false).map(({ href }) => href),
    ["/library?q=admin"],
  );
  assert.equal(paletteCommands("admin", true)[0].href, "/admin");
  assert.equal(paletteCommands("contact inbox", true)[0].href, "/admin/inbox");
  assert.ok(
    paletteCommands("contact inbox", false).every(
      ({ href }) => href !== "/admin/inbox",
    ),
  );
});
