import { loadSvelteClient, svelteClientUrl } from "./svelte-client.ts";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import { shareCapturePrefix } from "../src/lib/capture-link.ts";

test("iPhone capture saves automatically and closes after success", async () => {
  const source = await readFile(
    new URL("../src/routes/capture/+page.svelte", import.meta.url),
    "utf8",
  );
  const { js } = compile(source, {
    filename: "+page.svelte",
    generate: "client",
  });
  const code = js.code.replace(
    /^(import .*?)(["'])([^"']+)\2;/gm,
    (_, prefix: string, _quote: string, specifier: string) => {
      const resolved =
        specifier === "$app/navigation"
          ? "data:text/javascript,export const goto = (path) => history.replaceState(null, '', path)"
          : specifier === "svelte"
            ? svelteClientUrl.href
            : import.meta.resolve(specifier);
      return `${prefix}${JSON.stringify(resolved)};`;
    },
  );

  const url = "https://example.org/story";
  const { window } = new JSDOM("<main></main>", {
    url:
      shareCapturePrefix("https://bookmarks.example.org") +
      encodeURIComponent(url),
  });
  const requests: unknown[] = [];
  const responses = [
    Response.json({ error: "Could not save this page." }, { status: 409 }),
    Response.json({ id: "saved", trashed: false, message: "Saved." }),
  ];
  const originalClose = window.close.bind(window);
  let closes = 0;
  window.close = () => {
    closes++;
  };
  const globals = {
    window,
    document: window.document,
    location: window.location,
    history: window.history,
    Node: window.Node,
    Element: window.Element,
    Text: window.Text,
    HTMLElement: window.HTMLElement,
    fetch: (_path: string, init: RequestInit) => {
      assert.equal(window.location.hash, "");
      requests.push(JSON.parse(String(init.body)));
      return Promise.resolve(responses.shift());
    },
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  try {
    const { default: Capture } = await import(
      "data:text/javascript," + encodeURIComponent(code)
    );
    const { mount, unmount } = await loadSvelteClient();
    const target = window.document.querySelector("main")!;
    const instance = mount(Capture, { target });
    const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
    try {
      await settle();
      assert.deepEqual(requests, [{ url, via: "iphone" }]);
      assert.equal(
        target.querySelector("h1")?.textContent,
        "Could not save this page.",
      );
      assert.equal(closes, 0);

      const retry = target.querySelector("button")!;
      assert.equal(retry.textContent, "Try again");
      retry.click();
      await settle();
      assert.deepEqual(requests, [
        { url, via: "iphone" },
        {
          url,
          via: "iphone",
        },
      ]);
      assert.equal(closes, 1);
    } finally {
      await unmount(instance);
    }
  } finally {
    originalClose();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
