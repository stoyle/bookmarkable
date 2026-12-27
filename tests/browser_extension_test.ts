import assert from "node:assert/strict";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { strFromU8, unzipSync } from "fflate";
import { extensionArchive } from "../src/lib/server/browser-extension.ts";
import { captureFragment } from "../src/lib/capture-link.ts";

for (const browser of ["chromium", "firefox"] as const) {
  test(`${browser} extension hands only the active tab URL and title to its own instance`, () => {
    const origin = "https://library.example.org";
    const files = unzipSync(
      extensionArchive(origin, browser, Uint8Array.of(1)),
    );
    const manifest = JSON.parse(strFromU8(files["manifest.json"]));
    assert.deepEqual(manifest.permissions, ["activeTab"]);
    assert.equal(manifest.host_permissions, undefined);
    assert.deepEqual(
      manifest.background,
      browser === "chromium"
        ? { service_worker: "background.js" }
        : { scripts: ["background.js"] },
    );
    let click: ((tab: { url: string; title?: string }) => void) | undefined;
    let command: ((command: string) => void) | undefined;
    const popups: string[] = [];
    const tabs: string[] = [];
    const chrome = {
      action: {
        onClicked: {
          addListener(fn: typeof click) {
            click = fn;
          },
        },
      },
      commands: {
        onCommand: {
          addListener(fn: typeof command) {
            command = fn;
          },
        },
      },
      windows: {
        create({ url }: { url: string }) {
          popups.push(url);
        },
      },
      tabs: {
        create({ url }: { url: string }) {
          tabs.push(url);
        },
      },
    };
    runInNewContext(strFromU8(files["background.js"]), {
      chrome,
      URL,
      URLSearchParams,
    });
    assert.ok(click && command);
    assert.equal(popups.length, 0);
    const input = {
      url: "https://example.org/?a=1&b=2#notes",
      title: "Books & magazines",
    };
    click(input);
    const saved = new URL(popups[0]);
    assert.equal(saved.origin, origin);
    assert.equal(saved.pathname, "/capture");
    assert.equal(saved.search, "");
    assert.deepEqual(captureFragment(saved.hash).input.data, {
      ...input,
      quote: undefined,
    });
    command("open-bookmarks");
    assert.deepEqual(tabs, [origin + "/library?layout=bookmarks"]);
    click({ url: "about:config" });
    click({ url: "https://name:secret@example.org/" });
    assert.equal(popups.length, 1);
  });
}
