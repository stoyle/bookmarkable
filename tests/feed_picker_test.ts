import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import { render } from "svelte/server";

async function compilePicker(generate: "client" | "server") {
  async function compileComponent(
    filename: "Icon.svelte" | "ChoicePicker.svelte",
  ): Promise<string> {
    const url = new URL(`../src/lib/${filename}`, import.meta.url);
    const source = await Deno.readTextFile(url);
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

Deno.test("feed picker keeps a pre-hydration tap and exposes native filter links", async () => {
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
  const dom = new JSDOM(`<main>${body}</main>`, {
    url: "http://localhost/feeds?view=all",
  });
  const { window } = dom;
  const saved = new Map<string, PropertyDescriptor | undefined>();
  for (
    const key of [
      "window",
      "document",
      "Node",
      "Element",
      "Text",
      "HTMLElement",
      "HTMLInputElement",
      "HTMLMediaElement",
    ] as const
  ) {
    saved.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, {
      configurable: true,
      value: key === "window" ? window : window[key],
    });
  }
  try {
    const target = window.document.querySelector("main")!;
    const picker = target.querySelector("details")!;
    const summary = picker.querySelector("summary")!;
    summary.click();
    assert.equal(picker.open, true);

    const ClientPicker = await compilePicker("client");
    const client = new URL(
      "../../index-client.js",
      import.meta.resolve("svelte/internal/client"),
    );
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
  } finally {
    window.close();
    for (const [key, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
