import assert from "node:assert/strict";
import { test } from "node:test";
import {
  popularFeed,
  popularFeedTopic,
  popularFeedTopics,
} from "../src/lib/popular-feeds.ts";
import { subscriptionUrl } from "../src/lib/server/feed-subscriptions.ts";

test("the catalog has five distinct subscription URLs for each topic", () => {
  assert.deepEqual(popularFeedTopics.map(({ id }) => id), [
    "news",
    "norway",
    "tech",
    "politics",
    "economics",
    "science",
  ]);
  const urls = new Set<string>();
  for (const topic of popularFeedTopics) {
    assert.equal(topic.feeds.length, 5);
    for (const feed of topic.feeds) {
      assert.equal(subscriptionUrl(feed.url), feed.url);
      assert.equal(popularFeed(feed.url), feed);
      assert.ok(!urls.has(feed.url), feed.url);
      urls.add(feed.url);
    }
  }
});

test("the catalog falls back to News and accepts only its curated URLs", () => {
  assert.equal(popularFeedTopic(null).id, "news");
  assert.equal(popularFeedTopic("other").id, "news");
  assert.equal(popularFeedTopic("science").label, "Science");
  assert.equal(
    popularFeedTopic("norway").feeds[0].url,
    "https://www.nrk.no/toppsaker.rss",
  );
  assert.equal(popularFeed("https://example.org/feed"), undefined);
  assert.equal(popularFeed(null), undefined);
});
