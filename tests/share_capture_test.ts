import { loadSvelteClient } from "./svelte-client.ts";
import { registerHooks } from "node:module";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { loadComponent } from "./svelte-component.ts";
import { shareCapturePrefix } from "../src/lib/capture-link.ts";

const url = "https://example.org/story";
const origin = "https://bookmarks.example.org";
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

async function withCapture(
  destination: string,
  responses: Response[],
  run: (
    target: HTMLElement,
    requests: unknown[],
    closes: () => number,
  ) => Promise<void>,
) {
  const { window } = new JSDOM("<main></main>", { url: destination });
  const requests: unknown[] = [];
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
    HTMLInputElement: window.HTMLInputElement,
    HTMLMediaElement: window.HTMLMediaElement,
    Comment: window.Comment,
    customElements: window.customElements,
    fetch: (_path: string, init: RequestInit) => {
      assert.equal(window.location.hash, "");
      requests.push([init.method, JSON.parse(String(init.body))]);
      return Promise.resolve(responses.shift());
    },
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (specifier !== "$app/navigation") return next(specifier, context);
      return {
        url: "data:text/javascript,export const goto = (path) => history.replaceState(null, '', path)",
        shortCircuit: true,
      };
    },
  });
  try {
    const Capture = await loadComponent(
      "../routes/capture/+page.svelte",
      "client",
    );
    const { mount, unmount } = await loadSvelteClient();
    const target = window.document.querySelector("main")!;
    const instance = mount(Capture, { target });
    try {
      await settle();
      await run(target, requests, () => closes);
    } finally {
      await unmount(instance);
    }
  } finally {
    hooks.deregister();
    originalClose();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test("iPhone capture saves automatically and closes after success", async () => {
  await withCapture(
    shareCapturePrefix(origin) + encodeURIComponent(url),
    [
      Response.json({ error: "Could not save this page." }, { status: 409 }),
      Response.json({ id: "saved", trashed: false, message: "Saved." }),
    ],
    async (target, requests, closes) => {
      const post = ["POST", { url, via: "iphone" }];
      assert.deepEqual(requests, [post]);
      assert.equal(
        target.querySelector("h1")?.textContent,
        "Could not save this page.",
      );
      assert.equal(closes(), 0);
      const retry = target.querySelector("button")!;
      assert.equal(retry.textContent, "Try again");
      retry.click();
      await settle();
      assert.deepEqual(requests, [post, post]);
      assert.equal(closes(), 1);
    },
  );
});

test("bookmarklet saves immediately, stays open and submits only changed fields", async () => {
  const id = "00000000-0000-4000-8000-000000000002";
  await withCapture(
    origin + "/capture#" + new URLSearchParams({ url, title: "Story" }),
    [
      Response.json({
        id,
        message: "Saved to Read later.",
        editor: {
          title: "Story",
          tags: "",
          readLater: true,
          suggestedTags: [],
          collection: "",
          choices: [],
        },
      }),
      Response.json({ error: "Try again." }, { status: 409 }),
      Response.json({ message: "Changes saved." }),
    ],
    async (target, requests, closes) => {
      const post = ["POST", { url, title: "Story" }];
      assert.deepEqual(requests, [post]);
      assert.equal(closes(), 0);
      const queue = target.querySelector<HTMLInputElement>(
        'input[type="checkbox"]',
      )!;
      assert.equal(queue.checked, true);
      queue.click();
      await settle();
      const submit = target.querySelector<HTMLButtonElement>(
        'button[type="submit"]',
      )!;
      assert.equal(submit.textContent?.trim(), "Save changes");
      submit.click();
      await settle();
      const patch = ["PATCH", { id, readLater: false }];
      assert.deepEqual(requests, [post, patch]);
      assert.equal(
        target.querySelector('[role="alert"]')?.textContent,
        "Try again.",
      );
      assert.equal(queue.checked, false);
      assert.equal(closes(), 0);
      submit.click();
      await settle();
      assert.deepEqual(requests, [post, patch, patch]);
      assert.equal(closes(), 1);
    },
  );
});
