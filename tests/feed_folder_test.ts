import assert from "node:assert/strict";
import { test } from "node:test";
import { matchesFeedSubscription } from "../src/lib/feed-folder.ts";

test("subscription search matches terms across the feed title, URL and folder", () => {
  const feed = {
    title: "NRK Nyheter",
    url: "https://www.nrk.no/toppsaker.rss",
  };
  assert.ok(matchesFeedSubscription(feed, "Norsk", ""));
  assert.ok(matchesFeedSubscription(feed, "Norsk", "  NyHETER norsk  RSS "));
  assert.ok(matchesFeedSubscription(feed, "Unfiled", "unfiled"));
  assert.equal(matchesFeedSubscription(feed, "Norsk", "NRK sport"), false);
});
