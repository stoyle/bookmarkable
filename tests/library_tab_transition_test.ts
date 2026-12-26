import { test } from "node:test";
import assert from "node:assert/strict";
import {
  changesPrimaryTab,
  primaryTabPositionKey,
  tabWindowHref,
} from "../src/lib/library-tab-transition.ts";
import {
  readerDirection,
  transitionNavigation,
} from "../src/lib/navigation-transition.ts";

const url = (path: string) => new URL(path, "https://bookmarkable.test");

test("mobile tab positions match only the same list view", () => {
  assert.deepEqual(primaryTabPositionKey(url("/library")), {
    tab: "library",
    path: "/library",
  });
  assert.deepEqual(primaryTabPositionKey(url("/starred?q=article")), {
    tab: "starred",
    path: "/starred?q=article",
  });
  assert.deepEqual(
    primaryTabPositionKey(url("/feeds?topic=Tech&feed=id")),
    primaryTabPositionKey(url("/feeds?feed=id&topic=Tech")),
  );
  assert.notDeepEqual(
    primaryTabPositionKey(url("/feeds")),
    primaryTabPositionKey(url("/feeds?date=today")),
  );
  assert.equal(primaryTabPositionKey(url("/feeds/read/id")), undefined);
});

test("only transitions between distinct primary tabs animate", () => {
  assert.ok(changesPrimaryTab(url("/read-later"), url("/feeds")));
  assert.ok(changesPrimaryTab(url("/feeds?date=today"), url("/library")));
  assert.ok(changesPrimaryTab(url("/library"), url("/read-later")));
  assert.equal(
    changesPrimaryTab(url("/library"), url("/library?q=search")),
    false,
  );
  assert.equal(
    changesPrimaryTab(url("/feeds"), url("/feeds?date=today")),
    false,
  );
  assert.equal(changesPrimaryTab(url("/feeds"), url("/feeds/manage")), false);
  assert.ok(changesPrimaryTab(url("/library"), url("/starred")));
  assert.ok(changesPrimaryTab(url("/starred"), url("/read-later")));
  assert.equal(changesPrimaryTab(url("/starred"), url("/trash")), false);
  assert.equal(changesPrimaryTab(url("/library"), url("/read/item")), false);
  assert.equal(changesPrimaryTab(undefined, url("/feeds")), false);
  assert.equal(
    changesPrimaryTab(url("/feeds"), new URL("https://elsewhere.test/")),
    false,
  );
});

test("reader transition direction follows the adjacent item's exact URL", () => {
  for (const route of ["/read", "/feeds/read"]) {
    const from = url(`${route}/current`);
    const previous = `${route}/first?from=list`;
    const next = `${route}/last?from=list`;
    assert.equal(readerDirection(from, url(next), previous, next), "next");
    assert.equal(
      readerDirection(from, url(previous), previous, next),
      "previous",
    );
    assert.equal(
      readerDirection(from, url(`${route}/last?article=1`), previous, next),
      undefined,
    );
    assert.equal(
      readerDirection(from, url(`${route}/current?article=1`), previous, next),
      undefined,
    );
    assert.equal(readerDirection(from, url(next), previous, null), undefined);
  }
});

test("a view transition lets navigation commit before the new snapshot", async () => {
  const navigation = Promise.withResolvers<void>();
  let update: (() => Promise<void>) | undefined;
  const finished = Promise.withResolvers<void>();
  const resume = transitionNavigation(
    (callback) => {
      assert.equal(typeof callback, "function");
      update = callback as () => Promise<void>;
      return {
        ready: Promise.resolve(),
        finished: navigation.promise,
      } as ViewTransition;
    },
    navigation.promise,
    finished.resolve,
  );

  let resumed = false;
  void resume.then(() => (resumed = true));
  await Promise.resolve();
  assert.equal(resumed, false);
  assert.equal(update?.(), navigation.promise);
  await resume;
  assert.equal(resumed, true);
  navigation.resolve();
  await finished.promise;
});

test("a failed transition cannot block tab navigation", async () => {
  await transitionNavigation(() => {
    throw new Error("Could not start transition");
  }, Promise.resolve());

  await transitionNavigation(
    () =>
      ({
        ready: Promise.reject(new Error("Could not capture the previous tab")),
        finished: Promise.reject(new Error("Could not finish the transition")),
      }) as ViewTransition,
    Promise.resolve(),
  );
});

test("mobile tab restoration retains the loaded window for matching filters only", () => {
  const previous = url("/library?tag=books&page=3&span=3");
  assert.equal(
    tabWindowHref("/library?tag=books", previous),
    "/library?tag=books&page=3&span=3",
  );
  assert.equal(tabWindowHref("/library", previous), "/library");
  assert.notDeepEqual(
    primaryTabPositionKey(url("/library?span=2")),
    primaryTabPositionKey(url("/library")),
  );
  assert.equal(
    tabWindowHref("/feeds", url("/feeds?feed=news&span=2")),
    "/feeds?feed=news&span=2",
  );
  assert.equal(
    tabWindowHref("/feeds", url("/feeds?hidden=1&span=2")),
    "/feeds",
  );
});
