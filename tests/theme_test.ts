import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import { readTheme, themeGroups, themeKey } from "../src/lib/theme.ts";

Deno.test("appearance keeps legacy choices and falls back to Garden", () => {
  assert.equal(readTheme("light"), "light");
  assert.equal(readTheme("dark"), "dark");
  assert.equal(readTheme(null), "light");
  assert.equal(readTheme("unknown"), "light");
  assert.deepEqual(themeGroups.map(({ themes }) => themes.length), [3, 3]);
  for (const { themes } of themeGroups) {
    for (const { id } of themes) assert.equal(readTheme(id), id);
  }
});

Deno.test("theme previews revert on dismissal and persist only on apply", async () => {
  const client = new URL(
    "../../index-client.js",
    import.meta.resolve("svelte/internal/client"),
  );
  async function compileComponent(filename: string, icon?: string) {
    const url = new URL(`../src/lib/${filename}`, import.meta.url);
    const { js } = compile(await Deno.readTextFile(url), {
      filename,
      generate: "client",
    });
    const code = js.code.replace(
      /^(import .*?)(["'])([^"']+)\2;/gm,
      (_, prefix: string, _quote: string, specifier: string) => {
        const resolved = specifier === "./Icon.svelte"
          ? icon
          : specifier === "svelte"
          ? client.href
          : specifier.startsWith(".")
          ? new URL(specifier, url).href
          : import.meta.resolve(specifier);
        return `${prefix}${JSON.stringify(resolved)};`;
      },
    );
    return "data:text/javascript," + encodeURIComponent(code);
  }

  const { window } = new JSDOM('<html data-theme="parchment"></html>', {
    url: "https://bookmarks.example.org",
  });
  const { document, localStorage } = window;
  const globals = {
    window,
    document,
    localStorage,
    Node: window.Node,
    Comment: window.Comment,
    Element: window.Element,
    Text: window.Text,
    HTMLElement: window.HTMLElement,
    HTMLMediaElement: window.HTMLMediaElement,
  };
  const saved = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals)) {
    Object.defineProperty(globalThis, key, { configurable: true, value });
  }
  try {
    const { default: Picker } = await import(
      await compileComponent(
        "ThemePicker.svelte",
        await compileComponent("Icon.svelte"),
      )
    );
    const { mount, flushSync, unmount } = await import(client.href);
    const instance = mount(Picker, { target: document.body });
    try {
      flushSync();
      const dialog = document.querySelector("dialog")!;
      dialog.showModal = () => dialog.setAttribute("open", "");
      dialog.close = () => {
        dialog.removeAttribute("open");
        dialog.dispatchEvent(new window.Event("close"));
      };
      const root = document.documentElement;
      const open = document.querySelector<HTMLButtonElement>(".theme-toggle")!;
      const preview = (theme: string) => {
        document.querySelector<HTMLInputElement>(`input[value="${theme}"]`)!
          .click();
        flushSync();
        assert.equal(root.dataset.theme, theme);
      };
      localStorage.setItem(themeKey, "parchment");

      open.click();
      preview("midnight");
      preview("ember");
      assert.equal(localStorage.getItem(themeKey), "parchment");
      dialog.querySelector<HTMLButtonElement>(".dialog-actions button")!
        .click();
      assert.equal(root.dataset.theme, "parchment");

      open.click();
      preview("dark");
      dialog.dispatchEvent(
        new window.KeyboardEvent("keydown", {
          key: "Escape",
          cancelable: true,
        }),
      );
      assert.equal(root.dataset.theme, "parchment");

      open.click();
      preview("porcelain");
      dialog.querySelector("form")!.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
      assert.equal(root.dataset.theme, "porcelain");
      assert.equal(localStorage.getItem(themeKey), "porcelain");

      open.click();
      preview("midnight");
    } finally {
      await unmount(instance);
    }
    assert.equal(document.documentElement.dataset.theme, "porcelain");
  } finally {
    window.close();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
