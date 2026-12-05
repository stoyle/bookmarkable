import { test } from "node:test";
import assert from "node:assert/strict";
import {
  loadPublisherDomains,
  publisherDomainPolicy,
  refreshPublisherDomains,
} from "../src/lib/server/publisher-domains.ts";

function list(prefix: string) {
  return Array.from({ length: 1000 }, (_, i) => `${prefix}${i}.example`).join(
    "\n",
  );
}

test("startup only reads local lists and production waits for a valid threat list", async () => {
  const original = globalThis.fetch;
  let requests = 0;
  globalThis.fetch = () => {
    requests++;
    return Promise.resolve(new Response(list("live")));
  };
  try {
    await loadPublisherDomains(
      false,
      () => Promise.reject(new Error("missing")),
    );
    assert.equal(requests, 0);
    assert.equal(publisherDomainPolicy().fetchAllowed, true);

    await loadPublisherDomains(
      true,
      (path) =>
        Promise.resolve(
          path.endsWith("trackers.txt") ? list("tracker") : "incomplete",
        ),
    );
    assert.equal(requests, 0);
    assert.equal(publisherDomainPolicy().fetchAllowed, false);
    assert.equal(
      publisherDomainPolicy().block("tracker1.example", true),
      "tracker_domain",
    );

    await loadPublisherDomains(
      true,
      (path) =>
        Promise.resolve(
          path.endsWith("threats.txt") ? list("threat") : list("tracker"),
        ),
    );
    assert.equal(requests, 0);
    assert.equal(publisherDomainPolicy().fetchAllowed, true);
    assert.equal(
      publisherDomainPolicy().block("threat1.example", false),
      "threat_domain",
    );

    await refreshPublisherDomains();
    assert.equal(requests, 2);
    assert.equal(
      publisherDomainPolicy().block("live1.example", false),
      "threat_domain",
    );
  } finally {
    globalThis.fetch = original;
  }
});
