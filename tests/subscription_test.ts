import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { hasSubscriptionRestriction } from "../src/lib/server/subscription.ts";

function blocked(html: string) {
  const dom = new JSDOM(html);
  try {
    return hasSubscriptionRestriction(dom.window.document);
  } finally {
    dom.window.close();
  }
}

test("publisher restrictions include article sections and scoped microdata", () => {
  assert.ok(
    blocked(`<script type="application/ld+json">bad json</script>
    <script type="application/ld+json; charset=utf-8">
    {"@graph":[{"@type":"WebPage","mainEntity":{"@type":["NewsArticle"],
    "isAccessibleForFree":true,"hasPart":[{"@type":"WebPageElement","isAccessibleForFree":"False"}]}}]}</script>`),
  );
  assert.ok(
    blocked(
      '<article itemscope itemtype="https://schema.org/Article"><meta itemprop="isAccessibleForFree" content="false"></article>',
    ),
  );
});

test("free articles, paid products and subscription prompts remain readable", () => {
  assert.equal(
    blocked(`<script type="application/ld+json">
    [{"@type":"Article","isAccessibleForFree":"True","mentions":{"@type":"Article","isAccessibleForFree":false}},
    {"@type":"Event","isAccessibleForFree":false}]</script>
    <div itemscope itemtype="https://schema.org/Product"><meta itemprop="isAccessibleForFree" content="False"></div>
    <p class="paywall">Subscribe today</p>`),
    false,
  );
});
