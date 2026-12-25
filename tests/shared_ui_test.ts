import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { render } from "svelte/server";
import { loadComponent } from "./svelte-component.ts";

test("linked choices show current counts on the trigger and keep clear option labels", async () => {
  const picker = await loadComponent("ChoicePicker.svelte", "server");
  const options = [{ value: "read", label: "Read" }, {
    value: "unread",
    label: "Unread",
  }];
  for (const count of [0, 1, 20]) {
    const ui = JSDOM.fragment(
      render(picker, {
        props: {
          name: "view",
          label: "Reading status",
          options,
          value: "read",
          count,
          hrefFor: (view: string) => `/feeds?date=today&view=${view}`,
        },
      }).body,
    );
    assert.equal(
      ui.querySelector("summary")?.getAttribute("aria-label"),
      `Reading status: Read, ${count} ${count === 1 ? "item" : "items"}`,
    );
    assert.equal(ui.querySelector(".unread-badge")?.textContent, String(count));
    assert.equal(
      ui.querySelector("a[aria-current=true]")?.textContent.trim(),
      "Read",
    );
    assert.deepEqual(
      [...ui.querySelectorAll("a")].map((a) => a.getAttribute("href")),
      ["/feeds?date=today&view=read", "/feeds?date=today&view=unread"],
    );
  }
});

test("pagination supports known totals and lists with only a next-page flag", async () => {
  const pagination = await loadComponent("Pagination.svelte", "server");
  function links(page: number, pages?: number, hasNext?: boolean) {
    const ui = JSDOM.fragment(
      render(pagination, {
        props: {
          page,
          pages,
          hasNext,
          hrefFor: (p: number) => `?view=read&page=${p}`,
        },
      }).body,
    );
    return [...ui.querySelectorAll("a")].map((a) => a.getAttribute("href"));
  }
  assert.deepEqual(links(1, 1), []);
  assert.deepEqual(links(1, undefined, true), ["?view=read&page=2"]);
  assert.deepEqual(links(2, 3), ["?view=read&page=1", "?view=read&page=3"]);
  assert.deepEqual(links(3, 3), ["?view=read&page=2"]);
});

test("action errors take priority over success messages and links", async () => {
  const feedback = await loadComponent("ActionFeedback.svelte", "server");
  const message = (error?: string) =>
    JSDOM.fragment(
      render(feedback, {
        props: {
          result: { error, message: "Saved" },
          href: "/read/1",
        },
      }).body,
    );
  assert.equal(
    message().querySelector("[role=status] a")?.getAttribute("href"),
    "/read/1",
  );
  const failure = message("Could not save");
  assert.equal(
    failure.querySelector("[role=alert]")?.textContent.trim(),
    "Could not save",
  );
  assert.equal(failure.querySelector("a"), null);
});

test("destructive confirmations submit consent only through the final button", async () => {
  const actions = await loadComponent("ConfirmationActions.svelte", "server");
  const ui = JSDOM.fragment(
    render(actions, {
      props: { name: "confirm", value: "yes", label: "Empty trash" },
    }).body,
  );
  assert.equal(ui.querySelector("button[type=button]")?.textContent, "Cancel");
  assert.equal(
    ui.querySelector("button.destructive[type=submit][name=confirm][value=yes]")
      ?.textContent,
    "Empty trash",
  );
});
