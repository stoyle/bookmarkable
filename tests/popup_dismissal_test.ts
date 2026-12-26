import { readFile } from "node:fs/promises";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { type AST, parse } from "svelte/compiler";
import {
  dismissibleDialog,
  dismissiblePopup,
} from "../src/lib/popup-dismissal.ts";

function unguardedDialogs(source: string, filename: string) {
  const lines: number[] = [];
  function visit(node: unknown) {
    if (!node || typeof node !== "object") return;
    if ("type" in node) {
      const element = node as AST.RegularElement | AST.SvelteElement;
      const tag =
        element.type === "RegularElement"
          ? element.name
          : element.type === "SvelteElement" && element.tag.type === "Literal"
            ? element.tag.value
            : undefined;
      if (
        typeof tag === "string" &&
        tag.toLowerCase() === "dialog" &&
        !element.attributes.some(
          (attribute) =>
            attribute.type === "AttachTag" &&
            attribute.expression.type === "CallExpression" &&
            attribute.expression.callee.type === "Identifier" &&
            attribute.expression.callee.name === "fromAction" &&
            attribute.expression.arguments[0]?.type === "Identifier" &&
            attribute.expression.arguments[0].name === "dismissibleDialog",
        )
      )
        lines.push(source.slice(0, element.start).split("\n").length);
    }
    Object.values(node).forEach(visit);
  }
  visit(parse(source, { filename, modern: true }).fragment);
  return lines;
}

test("dialog guard finds nested and static dynamic dialogs without the shared action", () => {
  const source = [
    "<dialog {@attach fromAction(dismissibleDialog)} />",
    "{#if show}<dialog><input type='search'></dialog>{/if}",
    '<svelte:element this={"dialog"} />',
    '<svelte:element this={"dialog"} {@attach fromAction(dismissibleDialog)} />',
    "<!-- <dialog> -->",
    '<div role="dialog">Nonmodal popover</div>',
  ].join("\n");
  assert.deepEqual(unguardedDialogs(source, "Guard.svelte"), [2, 3]);
});

test("application dialogs use the shared Escape and backdrop dismissal action", async () => {
  const sourceDir = fileURLToPath(new URL("../src/", import.meta.url));
  const filenames = (await readdir(sourceDir, { recursive: true }))
    .filter((filename) => filename.endsWith(".svelte"))
    .sort();
  assert.ok(filenames.length, "Expected application components to check");
  const violations: string[] = [];
  for (const filename of filenames) {
    const source = await readFile(join(sourceDir, filename), "utf8");
    for (const line of unguardedDialogs(source, filename)) {
      violations.push(`src/${filename}:${line}`);
    }
  }
  assert.deepEqual(
    violations,
    [],
    "Add {@attach fromAction(dismissibleDialog)} to these <dialog> elements",
  );
});

test("the reader mounts keyboard help outside the article disclosure", async () => {
  const source = await readFile(
    new URL("../src/routes/read/[id]/+page.svelte", import.meta.url),
    "utf8",
  );
  let found = false;
  function visit(node: unknown, insideDetails = false) {
    if (!node || typeof node !== "object") return;
    if ("type" in node && "name" in node) {
      if (node.type === "Component" && node.name === "ShortcutHelp") {
        assert.equal(insideDetails, false);
        found = true;
      }
      insideDetails ||=
        node.type === "RegularElement" && node.name === "details";
    }
    Object.values(node).forEach((child) => {
      visit(child, insideDetails);
    });
  }
  visit(parse(source, { modern: true }).fragment);
  assert.equal(found, true);
});

test("popup dismissal closes the focused submenu first and restores focus on Escape", () => {
  const { window } = new JSDOM(`
    <details id="parent" open><summary>Filters</summary>
      <details id="child" open><summary>Website</summary><input></details>
    </details>
    <button id="outside">Outside</button>
    <dialog>Modal</dialog>
  `);
  const { document } = window;
  const parent = document.querySelector<HTMLDetailsElement>("#parent")!;
  const child = document.querySelector<HTMLDetailsElement>("#child")!;
  const input = child.querySelector("input")!;
  const dialog = document.querySelector("dialog")!;
  const actions = [dismissiblePopup(parent), dismissiblePopup(child)];
  const pressEscape = (target: Element) =>
    target.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      }),
    );
  try {
    dialog.setAttribute("open", "");
    dialog.dispatchEvent(
      new window.PointerEvent("pointerdown", {
        bubbles: true,
      }),
    );
    assert.equal(pressEscape(dialog), true);
    assert.equal(child.open, true);
    assert.equal(parent.open, true);
    dialog.removeAttribute("open");
    input.focus();
    assert.equal(pressEscape(input), false);
    assert.equal(child.open, false);
    assert.equal(parent.open, true);
    assert.equal(document.activeElement, child.querySelector("summary"));
    assert.equal(pressEscape(document.activeElement!), false);
    assert.equal(parent.open, false);
    assert.equal(document.activeElement, parent.querySelector("summary"));
    assert.equal(pressEscape(document.activeElement!), true);

    parent.open = true;
    child.open = true;
    const outside = document.querySelector<HTMLButtonElement>("#outside")!;
    outside.focus();
    assert.equal(
      outside.dispatchEvent(
        new window.PointerEvent("pointerdown", {
          bubbles: true,
          cancelable: true,
        }),
      ),
      true,
    );
    assert.equal(parent.open, false);
    assert.equal(child.open, false);
    assert.equal(document.activeElement, outside);
  } finally {
    for (const action of actions) action.destroy();
    window.close();
  }
});

test("a backdrop click closes a dialog only when dismissal is allowed", () => {
  const { window } = new JSDOM("<dialog open><input></dialog>");
  const dialog = window.document.querySelector("dialog")!;
  Object.defineProperty(dialog, "close", {
    value: () => dialog.removeAttribute("open"),
  });
  Object.defineProperty(dialog, "getBoundingClientRect", {
    value: () => new window.DOMRect(10, 10, 60, 60),
  });
  let pending = true;
  const action = dismissibleDialog(dialog, () => !pending);
  function click(from: number, to: number) {
    dialog.dispatchEvent(
      new window.PointerEvent("pointerdown", {
        clientX: from,
        clientY: from,
      }),
    );
    dialog.dispatchEvent(
      new window.MouseEvent("click", {
        clientX: to,
        clientY: to,
      }),
    );
  }
  try {
    click(5, 5);
    assert.equal(dialog.open, true);
    pending = false;
    click(20, 5);
    assert.equal(dialog.open, true);
    click(5, 5);
    assert.equal(dialog.open, false);
  } finally {
    action.destroy();
    window.close();
  }
});

test("Escape closes a dialog from a populated search without overriding child controls or pending saves", () => {
  const { window } = new JSDOM(
    '<dialog open><input type="search" value="feeds"></dialog>',
  );
  const dialog = window.document.querySelector("dialog")!;
  const input = dialog.querySelector("input")!;
  Object.defineProperty(dialog, "close", {
    value: () => dialog.removeAttribute("open"),
  });
  let pending = true;
  const action = dismissibleDialog(dialog, () => !pending);
  function pressEscape(options: KeyboardEventInit = {}) {
    return input.dispatchEvent(
      new window.KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
        ...options,
      }),
    );
  }
  try {
    assert.equal(pressEscape(), false);
    assert.equal(dialog.open, true);
    const cancel = () =>
      dialog.dispatchEvent(new window.Event("cancel", { cancelable: true }));
    assert.equal(cancel(), false);

    pending = false;
    assert.equal(cancel(), true);
    assert.equal(pressEscape({ isComposing: true }), true);
    assert.equal(pressEscape({ repeat: true }), false);
    input.addEventListener("keydown", (event) => event.preventDefault(), {
      once: true,
    });
    assert.equal(pressEscape(), false);
    assert.equal(dialog.open, true);
    assert.equal(pressEscape(), false);
    assert.equal(dialog.open, false);
    assert.equal(input.value, "feeds");
  } finally {
    action.destroy();
    window.close();
  }
});
