import { test } from "node:test";
import assert from "node:assert/strict";
import { renderSavedReader } from "../src/lib/server/reader-document.ts";

test("Reader reuses a document only for the same account, input, mode and filter revision", () => {
  const html = '<p>Text</p><img src="https://asset.example/photo.png">';
  const request = {
    account: "reader-one",
    id: "saved-link",
    version: 1,
    source: "https://publisher.example/article",
    mode: "proxied" as const,
    filterTrackers: true,
  };
  const allowed = { key: "first", fetchAllowed: true, block: () => null };
  const first = renderSavedReader(html, request, allowed);
  assert.match(first.html, /src="\/read\/saved-link\/image\/0\?version=1"/);
  assert.equal(renderSavedReader(html, request, allowed), first);
  assert.notEqual(
    renderSavedReader(html, { ...request, account: "reader-two" }, allowed),
    first,
  );
  const changed = renderSavedReader(
    html.replace("Text", "New"),
    request,
    allowed,
  );
  assert.match(changed.html, /New/);
  assert.notEqual(changed, first);
  const blocked = renderSavedReader(html, request, {
    key: "updated",
    fetchAllowed: true,
    block: () => "tracker_domain",
  });
  assert.doesNotMatch(blocked.html, /src=/);
  assert.deepEqual(blocked.blocked, [
    {
      hostname: "asset.example",
      reason: "tracker_domain",
    },
  ]);
  const privateView = renderSavedReader(
    html,
    { ...request, mode: "private" },
    allowed,
  );
  assert.doesNotMatch(privateView.html, /<img/);
  assert.deepEqual(privateView.blocked, []);
});

test("Direct Reader still omits security-blocked resources with tracker filtering off", () => {
  const result = renderSavedReader(
    '<img src="https://asset.example/photo.png">',
    {
      account: undefined,
      id: "saved-link",
      version: 1,
      source: "https://publisher.example/article",
      mode: "direct",
      filterTrackers: false,
    },
    { key: "security", fetchAllowed: true, block: () => "threat_domain" },
  );
  assert.doesNotMatch(result.html, /src=/);
  assert.deepEqual(result.blocked, [
    {
      hostname: "asset.example",
      reason: "threat_domain",
    },
  ]);
});
