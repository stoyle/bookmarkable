import { loadSvelteClient, svelteClientUrl } from "./svelte-client.ts";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { compile } from "svelte/compiler";
import {
  applyTheme,
  deviceAppearance,
  deviceTheme,
  readTheme,
  themeGroups,
  themeKey,
} from "../src/lib/theme.ts";

test("appearance keeps legacy choices and falls back to Garden", () => {
  assert.equal(readTheme("light"), "light");
  assert.equal(readTheme("dark"), "dark");
  assert.equal(readTheme(null), "light");
  assert.equal(readTheme("unknown"), "light");
  assert.equal(readTheme(deviceTheme), deviceTheme);
  assert.deepEqual(themeGroups.map(({ themes }) => themes.length), [4, 4]);
  for (const { themes } of themeGroups) {
    for (const { id } of themes) assert.equal(readTheme(id), id);
  }
});

test("Slate follows device appearance before the app loads", async () => {
  const boot = await readFile(
    new URL("../static/theme.js", import.meta.url),
    "utf8",
  );
  const { window } = new JSDOM("<html></html>", {
    url: "https://bookmarks.example.org",
    runScripts: "outside-only",
  });
  let dark = false;
  Object.defineProperty(window, "matchMedia", {
    value: (query: string) => {
      assert.equal(query, deviceAppearance);
      return { matches: dark };
    },
  });
  try {
    const root = window.document.documentElement;
    window.localStorage.setItem(themeKey, deviceTheme);
    window.eval(boot);
    assert.equal(root.dataset.theme, "slate-light");
    assert.equal(root.dataset.themePreference, deviceTheme);
    dark = true;
    window.eval(boot);
    assert.equal(root.dataset.theme, "slate-dark");
    dark = false;
    applyTheme(root, deviceTheme);
    assert.equal(root.dataset.theme, "slate-light");
    applyTheme(root, "slate-dark");
    assert.equal(root.dataset.theme, "slate-dark");
    assert.equal(root.dataset.themePreference, "slate-dark");
  } finally {
    window.close();
  }
});

test("theme previews revert on dismissal and persist only on apply", async () => {
  async function compileComponent(filename: string, icon?: string) {
    const url = new URL(`../src/lib/${filename}`, import.meta.url);
    const { js } = compile(await readFile(url, "utf8"), {
      filename,
      generate: "client",
    });
    const code = js.code.replace(
      /^(import .*?)(["'])([^"']+)\2;/gm,
      (_, prefix: string, _quote: string, specifier: string) => {
        const resolved = specifier === "./Icon.svelte"
          ? icon
          : specifier === "svelte"
          ? svelteClientUrl.href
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
    customElements: window.customElements,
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
    const { mount, flushSync, unmount } = await loadSvelteClient();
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
      const preview = (theme: string, displayed = theme) => {
        document.querySelector<HTMLInputElement>(`input[value="${theme}"]`)!
          .click();
        flushSync();
        assert.equal(root.dataset.theme, displayed);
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
      preview(deviceTheme, "slate-light");
      dialog.querySelector("form")!.dispatchEvent(
        new window.SubmitEvent("submit", { bubbles: true, cancelable: true }),
      );
      assert.equal(localStorage.getItem(themeKey), deviceTheme);

      open.click();
      assert.equal(
        dialog.querySelector("input:checked")?.getAttribute("value"),
        deviceTheme,
      );
      preview("slate-dark");
    } finally {
      await unmount(instance);
    }
    assert.equal(document.documentElement.dataset.theme, "slate-light");
    assert.equal(document.documentElement.dataset.themePreference, deviceTheme);
  } finally {
    window.close();
    for (const key of Object.keys(globals)) {
      if (saved[key]) Object.defineProperty(globalThis, key, saved[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
