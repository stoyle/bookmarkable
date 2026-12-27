import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";
import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { render } from "svelte/server";
import { loadComponent } from "./svelte-component.ts";

test("bookmark rows link to the collection even with no tags", async () => {
  const labels = await loadComponent("BookmarkLabels.svelte", "server");
  const collection = {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Books",
    icon: "",
  };
  for (const tags of [[], ["fiction"]]) {
    const ui = JSDOM.fragment(
      render(labels, { props: { collection, tags } }).body,
    );
    const links = Array.from(ui.querySelectorAll("a"));
    assert.equal(links.length, tags.length + 1);
    assert.equal(
      links[0].getAttribute("href"),
      `/library?collection=${collection.id}`,
    );
    if (tags.length)
      assert.equal(links[1].getAttribute("href"), "/library?tag=fiction");
  }
});
test("compact pins keep the original link and hide secondary actions", async () => {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      return specifier === "$app/forms"
        ? {
            url: "data:text/javascript,export function enhance(){}",
            shortCircuit: true,
          }
        : next(specifier, context);
    },
  });
  const tile = await loadComponent("BookmarkTile.svelte", "server").finally(
    () => hooks.deregister(),
  );
  const url = "https://example.org/notes";
  for (const compact of [true, false]) {
    const ui = JSDOM.fragment(
      render(tile, {
        props: {
          bookmark: {
            id: "one",
            url,
            domain: "example.org",
            pinned: true,
            starred: false,
            has_reader: false,
          },
          label: "Notes",
          compact,
          reader: "/read/one",
          from: "/library",
          actionUrl: (action: string) => `?/${action}`,
        },
      }).body,
    );
    const link = ui.querySelector(".bookmark-title");
    assert.equal(link?.getAttribute("href"), url);
    assert.equal(link?.querySelector("strong")?.textContent, "Notes");
    assert.equal(link?.querySelector(".site")?.textContent.trim(), "E");
    assert.equal(
      link?.querySelector("small")?.textContent,
      compact ? undefined : "example.org",
    );
    assert.equal(ui.querySelector("footer")?.hidden, compact);
    assert.ok(ui.querySelector("[data-bookmark-star]"));
  }
});

test("linked choices show current counts on the trigger and keep clear option labels", async () => {
  const picker = await loadComponent("ChoicePicker.svelte", "server");
  const options = [
    { value: "read", label: "Read" },
    {
      value: "unread",
      label: "Unread",
    },
  ];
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

test("feed issues start collapsed and keep individual retry actions", async () => {
  const status = await loadComponent("FeedCheckStatus.svelte", "server");
  const refreshTime = new Date("2026-03-10T12:00:00Z");
  const issue = {
    id: "a",
    title: "Journal",
    url: "https://journal.test/feed",
    refresh_error: "Timed out",
    refreshed_at: new Date("2026-03-09T10:00:00Z"),
  };
  const display = (count: number, checking = false) =>
    JSDOM.fragment(
      render(status, {
        props: {
          issues: [
            issue,
            {
              ...issue,
              id: "b",
              title: "",
              url: "https://daily.test/rss",
              refreshed_at: null,
            },
          ].slice(0, count),
          checking,
          refreshTime,
          formatDate: (date: Date) => date.toISOString(),
          action: "/feeds?/refresh",
          enhanceForm: () => {},
        },
      }).body,
    );
  const healthy = display(0);
  assert.equal(healthy.querySelector("details"), null);
  assert.equal(
    healthy.querySelector("time")?.dateTime,
    refreshTime.toISOString(),
  );
  assert.match(
    display(1).querySelector("summary")!.textContent,
    /1 feed issue\b/,
  );
  const details = display(2).querySelector("details")!;
  assert.equal(details.open, false);
  const summary = details.querySelector("summary")!;
  assert.match(summary.textContent, /2 feed issues/);
  assert.doesNotMatch(summary.textContent, /Timed out|Journal/);
  summary.click();
  assert.equal(details.open, true);
  assert.match(details.querySelector("li")!.textContent, /Timed out/);
  assert.equal(
    details.querySelector("li time")?.getAttribute("datetime"),
    issue.refreshed_at.toISOString(),
  );
  assert.deepEqual(
    [...details.querySelectorAll("button[name=feed]")].map((button) => [
      button.getAttribute("aria-label"),
      button.getAttribute("value"),
    ]),
    [
      ["Retry Journal", "a"],
      ["Retry daily.test", "b"],
    ],
  );
  assert.equal(display(2, true).querySelectorAll("button:disabled").length, 2);
});

test("forms use SvelteKit's attachment API directly", async () => {
  const root = new URL("../src/", import.meta.url);
  for (const path of await readdir(root, { recursive: true })) {
    if (path.endsWith(".svelte")) {
      const source = await readFile(new URL(path, root), "utf8");
      assert.doesNotMatch(
        source,
        /fromAction\(\s*enhance\b|use:enhance\b|\binvalidateAll\b/,
        path,
      );
    }
  }
});
