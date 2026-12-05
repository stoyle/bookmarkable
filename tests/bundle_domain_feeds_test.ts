import { test } from "node:test";
import assert from "node:assert/strict";
import { bundleSource } from "../scripts/bundle-domain-feeds.ts";

const valid = Array.from({ length: 1000 }, (_, i) => `d${i}.example`).join(
  "\n",
);

test("bundling uses the first valid feed unchanged", async () => {
  const urls: string[] = [];
  assert.equal(
    await bundleSource("trackers", (url) => {
      urls.push(url);
      return Promise.resolve(valid);
    }),
    valid,
  );
  assert.deepEqual(urls, [
    "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/light-onlydomains.txt",
  ]);
});

test("bundling falls back to the same upstream list for failed or incomplete downloads", async () => {
  for (const failure of [new Error("HTTP 503"), "<html>Unavailable</html>"]) {
    const urls: string[] = [];
    const source = await bundleSource("threats", (url) => {
      urls.push(url);
      if (urls.length === 2) return Promise.resolve(valid);
      if (failure instanceof Error) return Promise.reject(failure);
      return Promise.resolve(failure);
    });
    assert.equal(source, valid);
    assert.deepEqual(urls, [
      "https://cdn.jsdelivr.net/gh/hagezi/dns-blocklists@latest/wildcard/tif.mini-onlydomains.txt",
      "https://raw.githubusercontent.com/hagezi/dns-blocklists/main/wildcard/tif.mini-onlydomains.txt",
    ]);
  }
});

test("bundling fails when neither source supplies a valid list", async () => {
  await assert.rejects(
    bundleSource(
      "trackers",
      () => Promise.resolve("duplicate.example\n".repeat(1000)),
    ),
    /No valid source for trackers/,
  );
});
