import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

async function compilePicker(generate: "client" | "server") {
  async function compileComponent(
    filename: "Icon.svelte" | "ChoicePicker.svelte",
  ): Promise<string> {
    const url = new URL(`../src/lib/${filename}`, import.meta.url);
    const source = await readFile(url, "utf8");
    const { js } = compile(source, { filename, generate });
    return "data:text/javascript," + encodeURIComponent(js.code.replace(
      /^(import .*?)(["'])([^"']+)\2;/gm,
      (_, prefix: string, _quote: string, specifier: string) => {
        const resolved = specifier === "./Icon.svelte"
          ? icon
          : specifier.startsWith(".")
          ? new URL(specifier, url).href
          : import.meta.resolve(specifier);
        return `${prefix}${JSON.stringify(resolved)};`;
      },
    ));
  }

  const icon = await compileComponent("Icon.svelte");
  return (await import(await compileComponent("ChoicePicker.svelte"))).default;
}

test("feed picker keeps a pre-hydration tap and exposes native filter links", async () => {
  const props = {
    name: "feed",
    label: "Feed or folder",
    options: [
      { value: "", label: "All feeds" },
      { value: "feed=example", label: "Example feed" },
      { value: "folder=example", label: "Example folder" },
    ],
    value: "",
    searchPlaceholder: "Find a feed or folder",
    hrefFor: (value: string) =>
      value ? `/feeds?${value}&view=all` : "/feeds?view=all",
  };
  const ServerPicker = await compilePicker("server");
  const { body } = render(ServerPicker, { props });
  await withPickerDom(`<main>${body}</main>`, async (window) => {
    const target = window.document.querySelector("main")!;
    const picker = target.querySelector("details")!;
    const summary = picker.querySelector("summary")!;
    summary.click();
    assert.equal(picker.open, true);

    const ClientPicker = await compilePicker("client");
    const { flushSync, hydrate, unmount } = await import(client.href);
    const instance = hydrate(ClientPicker, { target, props, recover: false });
    try {
      flushSync();
      assert.equal(picker.open, true);
      assert.deepEqual(
        [...picker.querySelectorAll(".choice-option a")].map((link) => [
          link.getAttribute("href"),
          link.hasAttribute("data-sveltekit-reload"),
        ]),
        [
          ["/feeds?view=all", true],
          ["/feeds?feed=example&view=all", true],
          ["/feeds?folder=example&view=all", true],
        ],
      );
      summary.focus();
      picker.dispatchEvent(new window.Event("toggle"));
      assert.equal(window.document.activeElement, summary);

      const search = picker.querySelector("input")!;
      search.focus();
      search.dispatchEvent(
        new window.FocusEvent("focusout", {
          bubbles: true,
          relatedTarget: window.document.body,
        }),
      );
      assert.equal(picker.open, true);

      const feed = picker.querySelector<HTMLAnchorElement>('a[href*="feed="]')!;
      let nativeClick: boolean | undefined;
      window.addEventListener("click", (event) => {
        // JSDOM cannot perform the navigation.
        nativeClick = !event.defaultPrevented;
        event.preventDefault();
      }, { once: true });
      feed.click();
      assert.equal(nativeClick, true);
      assert.equal(picker.open, true);
    } finally {
      await unmount(instance);
    }
  });
});

const client = new URL(
  "../../index-client.js",
  import.meta.resolve("svelte/internal/client"),
);

async function withPickerDom(
  body: string,
  run: (window: JSDOM["window"]) => Promise<void>,
) {
  const dom = new JSDOM(body, {
    url: "http://localhost/feeds?view=all",
    pretendToBeVisual: true,
  });
  const { window } = dom;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (
    const key of [
      "window",
      "document",
      "Node",
      "Comment",
      "Element",
      "Text",
      "HTMLElement",
      "HTMLInputElement",
      "HTMLMediaElement",
      "requestAnimationFrame",
    ] as const
  ) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: key === "window" ? window : window[key],
    });
  }
  try {
    await run(window);
  } finally {
    window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}

test("bulk picker commits a label click even if focus leaves before activation", async () => {
  await withPickerDom(
    "<form></form><button>Outside</button>",
    async (window) => {
      const { document } = window;
      const form = document.querySelector("form")!;
      const outside = document.querySelector("button")!;
      const Picker = await compilePicker("client");
      const { mount, flushSync, unmount } = await import(client.href);
      const choices: string[] = [];
      const instance = mount(Picker, {
        target: form,
        props: {
          name: "action",
          label: "Bulk action",
          options: [
            { value: "read", label: "Mark read" },
            { value: "trash", label: "Move to Trash" },
          ],
          value: "read",
          onchange: (value: string) => choices.push(value),
        },
      });
      try {
        flushSync();
        const picker = form.querySelector("details")!;
        const summary = picker.querySelector("summary")!;
        summary.click();
        summary.focus();
        outside.focus();
        assert.equal(picker.open, true);
        const trash = form.querySelector<HTMLInputElement>('[value="trash"]')!;
        trash.labels![0].click();
        await new Promise(window.requestAnimationFrame);
        assert.equal(new window.FormData(form).get("action"), "trash");
        assert.deepEqual(choices, ["trash"]);
        assert.equal(summary.textContent.trim(), "Move to Trash");
        assert.equal(picker.open, false);
        assert.equal(document.activeElement, summary);

        summary.click();
        summary.dispatchEvent(
          new window.KeyboardEvent("keydown", { key: "Tab", bubbles: true }),
        );
        outside.focus();
        await new Promise(window.requestAnimationFrame);
        assert.equal(picker.open, false);
        assert.equal(document.activeElement, outside);
      } finally {
        await unmount(instance);
      }
    },
  );
});
