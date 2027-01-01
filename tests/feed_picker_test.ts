import { loadSvelteClient } from "./svelte-client.ts";
import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { loadComponent } from "./svelte-component.ts";
import { render } from "svelte/server";

function compilePicker(
  generate: "client" | "server",
  filename:
    | "ChoicePicker.svelte"
    | "TagInput.svelte"
    | "ConfirmationActions.svelte" = "ChoicePicker.svelte",
) {
  return loadComponent(filename, generate);
}

test("a tag tap commits after the input blurs, while a canceled swipe does not", async () => {
  await withPickerDom("<form></form>", async (window) => {
    const { document } = window;
    const target = document.querySelector("form")!;
    const Picker = await compilePicker("client", "TagInput.svelte");
    const { flushSync, mount, unmount } = await loadSvelteClient();
    const instance = mount(Picker, {
      target,
      props: { id: "tags", tags: ["database"], value: "rust" },
    });
    try {
      flushSync();
      const input = target.querySelector<HTMLInputElement>("#tags")!;
      input.value = "da";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
      flushSync();
      const showOption = () => {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        input.dispatchEvent(new window.Event("select"));
        flushSync();
        return target.querySelector<HTMLElement>('[role="option"]')!;
      };
      const touch = (type: string) =>
        new window.PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          pointerType: "touch",
          pointerId: 1,
          isPrimary: true,
        });
      let option = showOption();
      option.dispatchEvent(touch("pointerdown"));
      input.blur();
      flushSync();
      assert.equal(option.isConnected, true);
      option.dispatchEvent(touch("pointercancel"));
      flushSync();
      assert.equal(input.value, "da");
      assert.equal(option.isConnected, false);

      option = showOption();
      Object.defineProperty(document, "elementFromPoint", {
        value: () => option,
      });
      option.dispatchEvent(touch("pointerdown"));
      input.blur();
      flushSync();
      option.dispatchEvent(touch("pointerup"));
      option.click();
      flushSync();
      const savedTags = () => new window.FormData(target).get("tags");
      assert.equal(savedTags(), "rust, database");
      assert.equal(document.activeElement, input);
      assert.equal(input.value, "");
      input.value = "data science";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
      input.dispatchEvent(
        new window.KeyboardEvent("keydown", { key: "Enter", bubbles: true }),
      );
      flushSync();
      assert.equal(savedTags(), "rust, database, data science");
      target
        .querySelector<HTMLButtonElement>('[aria-label="Remove tag database"]')!
        .click();
      flushSync();
      assert.equal(savedTags(), "rust, data science");
      input.value = "news, travel";
      input.dispatchEvent(new window.Event("input", { bubbles: true }));
      flushSync();
      assert.equal(input.value, "travel");
      assert.equal(savedTags(), "rust, data science, news, travel");
    } finally {
      await unmount(instance);
    }
  });
});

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
    const { flushSync, hydrate, unmount } = await loadSvelteClient();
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
      window.addEventListener(
        "click",
        (event) => {
          // JSDOM cannot perform the navigation.
          nativeClick = !event.defaultPrevented;
          event.preventDefault();
        },
        { once: true },
      );
      feed.click();
      assert.equal(nativeClick, true);
      assert.equal(picker.open, true);
    } finally {
      await unmount(instance);
    }
  });
});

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
  for (const key of [
    "window",
    "document",
    "customElements",
    "Node",
    "Comment",
    "Element",
    "Text",
    "HTMLElement",
    "HTMLInputElement",
    "HTMLMediaElement",
    "requestAnimationFrame",
  ] as const) {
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

test("searchable links accept typing on open and after navigating options", async () => {
  await withPickerDom("<main></main>", async (window) => {
    const { document } = window;
    const target = document.querySelector("main")!;
    const Picker = await compilePicker("client");
    const { mount, flushSync, unmount } = await loadSvelteClient();
    const instance = mount(Picker, {
      target,
      props: {
        name: "feed",
        label: "Feed or folder",
        options: [
          { value: "", label: "All feeds" },
          { value: "tech", label: "Technology" },
        ],
        value: "",
        searchPlaceholder: "Find a feed or folder",
        hrefFor: (value: string) => `/feeds?folder=${value}`,
      },
    });
    try {
      flushSync();
      const picker = target.querySelector("details")!;
      const trigger = picker.querySelector("summary")!;
      const search = picker.querySelector("input")!;
      const press = (key: string, options: KeyboardEventInit = {}) => {
        const event = new window.KeyboardEvent("keydown", {
          key,
          bubbles: true,
          cancelable: true,
          ...options,
        });
        document.activeElement!.dispatchEvent(event);
        flushSync();
        return event.defaultPrevented;
      };
      trigger.focus();
      trigger.click();
      picker.dispatchEvent(new window.Event("toggle"));
      assert.equal(document.activeElement, search);
      press("ArrowDown");
      assert.equal(document.activeElement, picker.querySelector("a"));
      assert.equal(press("k", { metaKey: true }), false);
      assert.equal(press("T", { shiftKey: true }), true);
      assert.equal(document.activeElement, search);
      assert.equal(search.value, "T");
      assert.equal(picker.querySelectorAll("a").length, 1);
      assert.equal(
        picker.querySelector("a")?.textContent?.trim(),
        "Technology",
      );
      press("Escape");
      assert.equal(picker.open, false);
      assert.equal(document.activeElement, trigger);
    } finally {
      await unmount(instance);
    }
  });
});

test("bulk picker commits a label click even if focus leaves before activation", async () => {
  await withPickerDom(
    "<form></form><button>Outside</button>",
    async (window) => {
      const { document } = window;
      const form = document.querySelector("form")!;
      const outside = document.querySelector("button")!;
      const Picker = await compilePicker("client");
      const { mount, flushSync, unmount } = await loadSvelteClient();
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

test("cancel resets a confirmation without submitting and focuses its trigger", async () => {
  await withPickerDom(
    '<details open><summary>Remove</summary><form><input type="checkbox" name="confirm"></form></details>',
    async (window) => {
      const { document } = window;
      const target = document.querySelector("form")!;
      const Actions = await compilePicker(
        "client",
        "ConfirmationActions.svelte",
      );
      const { flushSync, mount, unmount } = await loadSvelteClient();
      const instance = mount(Actions, {
        target,
        props: { label: "Remove", name: "operation", value: "delete" },
      });
      try {
        flushSync();
        const [cancel, confirm] = target.querySelectorAll("button");
        assert.equal(cancel.type, "button");
        assert.equal(confirm.type, "submit");
        assert.equal(
          new window.FormData(target, confirm).get("operation"),
          "delete",
        );
        const checkbox = target.querySelector("input")!;
        checkbox.checked = true;
        cancel.click();
        assert.equal(checkbox.checked, false);
        assert.equal(document.querySelector("details")!.open, false);
        assert.equal(document.activeElement, document.querySelector("summary"));
      } finally {
        await unmount(instance);
      }
    },
  );
});

test("collection icons support presets, custom values and restoring the folder", async () => {
  await withPickerDom("<form></form>", async (window) => {
    const target = window.document.querySelector("form")!;
    const Picker = await loadComponent("CollectionIconPicker.svelte", "client");
    const { mount, flushSync, unmount } = await loadSvelteClient();
    const instance = mount(Picker, { target, props: { initial: "🚲" } });
    try {
      flushSync();
      const saved = () => new window.FormData(target).getAll("icon");
      const choose = (label: string) => {
        target
          .querySelector<HTMLInputElement>(
            `input[type=radio][aria-label="${label}"]`,
          )!
          .click();
        flushSync();
      };
      assert.deepEqual(saved(), ["🚲"]);
      choose("Books");
      assert.deepEqual(saved(), ["📚"]);
      choose("Custom icon");
      assert.deepEqual(saved(), ["🚲"]);
      choose("Default folder");
      assert.deepEqual(saved(), [""]);
    } finally {
      await unmount(instance);
    }
  });
});
