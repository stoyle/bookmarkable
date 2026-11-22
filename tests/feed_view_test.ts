import assert from "node:assert/strict";
import { feedView, setFeedView } from "../src/lib/feed-view.ts";

Deno.test("feed links default to unread and preserve explicit views", () => {
  assert.equal(feedView(null), "unread");
  assert.equal(feedView("unknown"), "unread");
  const query = new URLSearchParams({ feed: "subscription" });
  for (const view of ["all", "today", "unread"] as const) {
    setFeedView(query, view);
    assert.equal(query.get("view"), view === "unread" ? null : view);
    assert.equal(feedView(query.get("view")), view);
    assert.equal(query.get("feed"), "subscription");
  }
});
