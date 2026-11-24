import assert from "node:assert/strict";
import {
  changesPrimaryTab,
  transitionLibraryTab,
} from "../src/lib/library-tab-transition.ts";

const url = (path: string) => new URL(path, "https://bookmarkable.test");

Deno.test("only transitions between distinct primary tabs animate", () => {
  assert.ok(changesPrimaryTab(url("/?view=queue"), url("/feeds")));
  assert.ok(changesPrimaryTab(url("/feeds?date=today"), url("/?view=library")));
  assert.ok(changesPrimaryTab(url("/"), url("/?view=queue")));
  assert.equal(changesPrimaryTab(url("/"), url("/?q=search")), false);
  assert.equal(
    changesPrimaryTab(url("/feeds"), url("/feeds?date=today")),
    false,
  );
  assert.equal(changesPrimaryTab(url("/feeds"), url("/feeds/manage")), false);
  assert.equal(changesPrimaryTab(url("/"), url("/?view=starred")), false);
  assert.equal(changesPrimaryTab(url("/"), url("/read/item")), false);
  assert.equal(changesPrimaryTab(undefined, url("/feeds")), false);
  assert.equal(
    changesPrimaryTab(url("/feeds"), new URL("https://elsewhere.test/")),
    false,
  );
});

Deno.test("the tab transition lets navigation commit before the new snapshot", async () => {
  const navigation = Promise.withResolvers<void>();
  let update: (() => Promise<void>) | undefined;
  const resume = transitionLibraryTab((callback) => {
    assert.equal(typeof callback, "function");
    update = callback as () => Promise<void>;
    return {
      ready: Promise.resolve(),
      finished: navigation.promise,
    } as ViewTransition;
  }, navigation.promise);

  let resumed = false;
  void resume.then(() => resumed = true);
  await Promise.resolve();
  assert.equal(resumed, false);
  assert.equal(update?.(), navigation.promise);
  await resume;
  assert.equal(resumed, true);
  navigation.resolve();
});

Deno.test("a failed transition cannot block tab navigation", async () => {
  await transitionLibraryTab(() => {
    throw new Error("Could not start transition");
  }, Promise.resolve());

  await transitionLibraryTab(() =>
    ({
      ready: Promise.reject(new Error("Could not capture the previous tab")),
      finished: Promise.reject(new Error("Could not finish the transition")),
    }) as ViewTransition, Promise.resolve());
});
